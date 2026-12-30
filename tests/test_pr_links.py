"""PR links use explicit GitHub identity and never expose remote credentials."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import pr_links
from library_db import Library


class PRLinksTests(unittest.TestCase):
    def test_only_canonical_pull_urls(self):
        for url in ("javascript:alert(1)", "https://github.com.evil.example/a/b/pull/1",
                    "https://user@github.com/a/b/pull/1", "http://github.com/a/b/pull/1",
                    "https://github.com/a/b/pull/1?next=x", "https://github.com/a/b/issues/1",
                    "https://github.com/a/../pull/1", "https://github.com/a/b/pull/0",
                    "https://github.com/a/b/pull/1#discussion"):
            self.assertEqual(pr_links.pull_url(url), "", url)
        self.assertEqual(pr_links.pull_url("https://github.com/acme/widget/pull/12/"),
                         "https://github.com/acme/widget/pull/12")

    def test_origin_requires_github_and_drops_credentials(self):
        for origin in ("git@github.com:acme/widget.git", "https://github.com/acme/widget.git",
                       "ssh://git@github.com/acme/widget.git", "https://token@github.com/acme/widget"):
            self.assertEqual(pr_links.github_origin(origin), "acme/widget")
        for origin in ("/tmp/acme/widget", "git@gitlab.com:acme/widget.git",
                       "https://github.com.evil.example/acme/widget", "https://github.com:999/acme/widget"):
            self.assertEqual(pr_links.github_origin(origin), "")

    def test_legacy_and_context_resolution(self):
        self.assertEqual(pr_links.resolve({"name": "#12", "repo": "acme/widget"}),
                         "https://github.com/acme/widget/pull/12")
        self.assertEqual(pr_links.resolve({"name": "#12", "repo": "acme/widget", "url": ""}), "")
        self.assertEqual(pr_links.resolve({"name": "Feature branch", "repo": "acme/widget"}), "")
        self.assertEqual(pr_links.resolve({"name": "#12", "repo": "acme/widget", "url": ""},
                                          {"url": "https://github.com/acme/widget/pull/13"}), "")
        self.assertEqual(pr_links.resolve({"name": "Feature", "url": ""},
                                          {"url": "https://github.com/acme/widget/pull/12"}),
                         "https://github.com/acme/widget/pull/12")
        inferred = {"name": "#12", "url": "https://github.com/fork/widget/pull/12"}
        self.assertEqual(pr_links.resolve(inferred, {"url": "https://github.com/upstream/widget/pull/12"}),
                         "https://github.com/upstream/widget/pull/12")
        self.assertEqual(pr_links.resolve(inferred, peer={"url": "https://github.com/upstream/widget/pull/12"}),
                         "https://github.com/upstream/widget/pull/12")
        self.assertEqual(pr_links.resolve({"name": "#12", "url": ""}, peer={"url": "https://github.com/acme/widget/pull/13"}), "")
        self.assertEqual(pr_links.resolve({"name": "#12", "repo": "acme/widget"},
                                          {"url": "https://gitlab.com/acme/widget/-/merge_requests/12"}), "")

    def test_old_library_links_are_projected_without_mutating_sources(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Library(Path(tmp))
            meta = {"title": "Trial", "repository": "acme/widget", "mode": "self",
                    "prs": [{"number": 12, "title": "Change"}], "findings": 0, "files": 1}
            source = {"graph": {"prs": [{"key": "A", "name": "#12", "repo": "acme/widget"}]}}
            rid = db.save(source, meta)
            db.put_state(rid, {"revision": "0", "state": {"note": "private"},
                               "progress": {"reviewed": 0, "total": 1, "unit": "files"}})
            self.assertEqual(db.list()[0]["prs"][0]["url"], "https://github.com/acme/widget/pull/12")
            self.assertEqual(db.get(rid), source)
            self.assertEqual(db.state(rid)["state"], {"note": "private"})
            other = {"graph": {"prs": [{"key": "A", "name": "#12", "repo": "acme/widget", "url": ""}]},
                     "contexts": {"A": {"url": "https://gitlab.com/acme/widget/-/merge_requests/12"}}}
            other_id = db.save(other, meta)
            self.assertEqual(next(r for r in db.list() if r["id"] == other_id)["prs"][0]["url"], "")

    def test_graph_records_origin_or_explicit_url(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "repo"
            repo.mkdir()
            def git(*args):
                return subprocess.run(["git", "-C", str(repo), "-c", "user.name=Test",
                    "-c", "user.email=test@example.com", *args], check=True, capture_output=True, text=True)
            git("init", "-q", "-b", "main")
            (repo / "a.ts").write_text("one\n")
            git("add", ".")
            git("commit", "-qm", "Base")
            git("checkout", "-qb", "feature")
            (repo / "a.ts").write_text("two\n")
            git("commit", "-qam", "Change")
            git("remote", "add", "origin", "git@github.com:acme/widget.git")
            output = Path(tmp) / "graphs.json"
            args = [sys.executable, "-B", str(ROOT / "scripts/build_graph.py"), "--no-manifest",
                    "--out", str(output), "--pr", "A", str(repo), "main...feature", "--name", "A", "A #12"]
            subprocess.run(args, check=True, capture_output=True)
            self.assertEqual(json.loads(output.read_text())["prs"][0]["url"], "https://github.com/acme/widget/pull/12")
            git("remote", "set-url", "origin", "git@gitlab.com:acme/widget.git")
            subprocess.run(args, check=True, capture_output=True)
            self.assertEqual(json.loads(output.read_text())["prs"][0]["url"], "")
            subprocess.run(args + ["--url", "A", "https://github.com/acme/widget/pull/12"], check=True, capture_output=True)
            self.assertEqual(json.loads(output.read_text())["prs"][0]["url"], "https://github.com/acme/widget/pull/12")
            bad = subprocess.run(args + ["--url", "A", "https://github.com/acme/widget/pull/13"], capture_output=True)
            self.assertNotEqual(bad.returncode, 0)
            # Explicit destination URLs survive a refresh even with a non-GitHub origin.
            build = [a for a in args if a != "--no-manifest"]
            subprocess.run(build + ["--url", "A", "https://github.com/upstream/widget/pull/12"], check=True, capture_output=True)
            manifest = json.loads((Path(tmp) / "review-map.json").read_text())
            self.assertEqual(manifest["build_graph"]["urls"], [["A", "https://github.com/upstream/widget/pull/12"]])
            def run(script, *arguments):
                result = subprocess.run([sys.executable, "-B", str(ROOT / "scripts" / script), *map(str, arguments)],
                                        capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            diffs, narrative, page = (Path(tmp) / name for name in ("diffs.json", "narrative.html", "review.html"))
            narrative.write_text("<h1>Review</h1>\n<!-- review-map:graph -->\n")
            run("gen_diffs.py", "--graph", output, "--out", diffs, "--pr", "A", repo, "main...feature")
            run("assemble.py", "--graph", output, "--diffs", diffs, "--narrative", narrative, "--title", "Review", "--out", page)
            run("refresh.py", tmp)
            self.assertEqual(json.loads(output.read_text())["prs"][0]["url"], "https://github.com/upstream/widget/pull/12")


if __name__ == "__main__":
    unittest.main()
