"""Local SQLite, HTTP and CLI lifecycle regression checks with synthetic input."""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "examples"))
from demo import build
from library_db import Library, Conflict


class StorageTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        self.db = Library(self.home)
        self.meta = {"title": "Trial", "repository": "example/demo", "mode": "self",
                     "prs": [], "findings": 2, "files": 4}
        self.bundle = {"source": "a" * 10000}
        self.id = self.db.save(self.bundle, self.meta)
        self.first = {"state": {"comment": "że"}, "revision": "0",
                      "progress": {"reviewed": 1, "total": 2, "unit": "findings"}}

    def test_isolation_compression_and_resume(self):
        self.assertEqual(self.db.db.stat().st_mode & 0o777, 0o600)
        self.db.put_state(self.id, self.first)
        db = Library(self.home)
        self.assertEqual(db.save(self.bundle, self.meta), self.id)
        self.assertEqual(db.get(self.id), self.bundle)
        with db.connect() as con:
            self.assertLess(con.execute("select length(bundle) from reviews").fetchone()[0], 1024)
        self.assertEqual(len(db.list()), 1)
        self.assertEqual(db.list()[0]["status"], "in-progress")
        other = db.save({"source": "new"}, self.meta)
        self.assertNotEqual(other, self.id)
        self.assertEqual(db.state(other)["state"], {})
        self.assertEqual(db.state(self.id)["state"], self.first["state"])
        self.assertNotIn("comment", json.dumps(db.list()))

    def test_concurrent_updates_do_not_erase_a_draft(self):
        def write(i):
            try:
                return self.db.put_state(self.id, dict(self.first, state={"note": str(i)}))
            except Conflict:
                return None
        with ThreadPoolExecutor(4) as pool:
            result = list(pool.map(write, range(4)))
        self.assertEqual(result.count({"revision": "1"}), 1)
        self.assertEqual(result.count(None), 3)
        self.assertEqual(self.db.state(self.id)["state"], {"note": str(result.index({"revision": "1"}))})

    def test_invalid_state_does_not_replace_data(self):
        for bad in ({"state": ["a"]}, {"state": {"note": 2}}, {"revision": 0},
                    {"progress": {"reviewed": -1, "total": 2, "unit": "files"}}):
            with self.assertRaises(ValueError):
                self.db.put_state(self.id, {**self.first, **bad})
        self.assertEqual(self.db.state(self.id), {"state": {}, "revision": "0"})

    def test_newer_schema_remains_untouched(self):
        with self.db.connect() as con:
            con.execute("PRAGMA user_version=9")
        with self.assertRaises(ValueError):
            Library(self.home)
        with self.db.connect() as con:
            self.assertEqual(con.execute("PRAGMA user_version").fetchone()[0], 9)


class LocalAppTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="map integration ")
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.source = self.home / "raw"
        self.source.mkdir()
        build(self.source)
        self.addCleanup(self.cli, "stop")

    def cli(self, *args, fail=False):
        result = subprocess.run(
            [sys.executable, "-B", ROOT / "bin/pr-review-map", *args], cwd=self.home,
            env={**os.environ, "PR_REVIEW_MAP_HOME": str(self.home / "private")},
            timeout=30, text=True, capture_output=True,
        )
        self.assertEqual(result.returncode == 0, not fail, result.stderr)
        return result.stdout.strip()

    def http(self, path, method="GET", headers=None, data=None, expected=200):
        c = HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            c.request(method, path, body=data, headers=headers or {})
            response = c.getresponse()
            body = response.read().decode()
            self.assertEqual(response.status, expected, body[:100])
            self.assertIsNone(response.getheader("Access-Control-Allow-Origin"))
            self.assertEqual(response.getheader("Cache-Control"), "no-store")
            return body
        finally:
            c.close()

    def test_concurrent_startup_stale_port_and_restart(self):
        private = self.home / "private"
        private.mkdir(mode=0o700)
        (private / "server.json").write_text('{"broken":')
        with ThreadPoolExecutor(3) as pool:
            urls = list(pool.map(lambda _: self.cli("open", "--no-open"), range(3)))
        self.assertEqual(len(set(urls)), 1)
        self.assertTrue(urls[0].startswith("http://127.0.0.1:"))
        self.assertEqual(urls[0], self.cli("status"))
        self.cli("stop")
        self.assertEqual("Stopped", self.cli("status"))
        self.assertTrue(self.cli("open", "--no-open").startswith("http://127.0.0.1:"))

    def test_state_survives_restart_but_is_excluded_from_exports(self):
        url = urlsplit(self.cli("open", self.source, "--no-open"))
        self.port = url.port
        self.assertRegex(url.path, "^/reviews/[a-f0-9]{32}$")
        rid = url.path.split("/")[-1]
        self.assertIn("Review library", self.http("/"))
        self.assertEqual(self.cli("open", self.source, "--no-open"), url.geturl())
        self.assertFalse(list((self.home / "private").rglob("*.html")))
        page = self.http(url.path)
        config = json.loads(re.search('id="web-review-config">(.*?)</script>', page).group(1))
        state = "/api" + url.path + "/state"
        payload = json.dumps({"state": {"draft": "PRIVATE-WORD</script>"}, "revision": "0",
                              "progress": {"unit": "findings", "reviewed": 1, "total": 1}})
        headers = {"Content-Type": "application/json", "X-Review-Token": config["token"]}
        self.http(state, "PUT", headers, payload)
        self.http(state, "PUT", headers, payload, 409)
        self.cli("stop")
        self.port = urlsplit(self.cli("open", rid, "--no-open")).port
        self.assertEqual(json.loads(self.http(state))["state"], json.loads(payload)["state"])
        self.assertEqual(json.loads(self.cli("list", "--json"))["reviews"][0]["status"], "complete")
        self.assertNotIn("PRIVATE-WORD</script>", self.http(url.path))
        out = self.home / "snapshot.html"
        self.cli("export", rid, "--out", out)
        self.cli("export", rid, "--out", out, fail=True)
        for snapshot in (self.http(url.path + "/export"), out.read_text()):
            self.assertIn("Stock limit", snapshot)
            for private in ("PRIVATE-WORD", config["token"], "web-review-config"):
                self.assertNotIn(private, snapshot)

    def test_origin_host_and_write_protection(self):
        url = urlsplit(self.cli("open", self.source, "--no-open"))
        self.port = url.port
        for header in ({"Origin": "https://example.invalid"}, {"Host": "example.invalid"},
                       {"Sec-Fetch-Site": "cross-site"}):
            self.http("/api/reviews", headers=header, expected=403)
        self.http("/api" + url.path + "/state", "PUT", {}, "{}", 403)
        self.http("/api/shutdown", "POST", expected=403)
        self.http("/assets/library/../../VERSION", expected=404)
        self.http("/api/reviews", "POST", expected=404)
        self.http("/reviews/" + "f" * 32, expected=404)
        self.assertEqual(json.loads(self.http("/api/reviews"))["reviews"][0]["status"], "not-started")


if __name__ == "__main__":
    unittest.main()
