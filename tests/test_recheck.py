"""An agent can recheck old findings without access to the user's drafts."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "examples"))
sys.path.insert(0, str(ROOT / "scripts"))
from demo import build
from library import open_review
from library_db import Library
from library_render import load_bundle, bundle_metadata
from recheck import check_coverage, prepare, TASKS


class RecheckTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.out = self.root / "agent run"
        self.db = Library(self.root)
        build(self.root)
        bundle = load_bundle(self.root, title="Stock review", storage_key="stable-key")
        self.rid = self.db.save(bundle, bundle_metadata(bundle))
        self.db.put_state(self.rid, {"revision": "0", "state": {"comment": "private text"}})

    def test_prepare_private_agent_working_copy(self):
        proc = subprocess.run(
            [sys.executable, "-B", ROOT / "bin/pr-review-map", "recheck", self.rid, "--out", self.out],
            env={**os.environ, "PR_REVIEW_MAP_HOME": str(self.root)}, cwd=self.root,
            capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("No checks have run", proc.stdout)
        self.assertEqual(self.out.stat().st_mode & 0o777, 0o700)
        work = json.loads((self.out / TASKS).read_text())
        self.assertEqual(len(work["candidates"]), 1)
        task = work["candidates"][0]
        self.assertEqual(task["id"], "stock-boundary")
        self.assertEqual(task["pr"], "P")
        self.assertTrue(task["plan"]["steps"])
        self.assertEqual(load_bundle(self.out)["storageKey"], "stable-key")
        self.assertEqual(load_bundle(self.out)["title"], "Stock review")
        for path in self.out.iterdir():
            self.assertNotIn(b"private text", path.read_bytes())
        self.assertEqual(self.db.state(self.rid)["state"], {"comment": "private text"})
        self.assertEqual(len(self.db.list()), 1)
        with self.assertRaises(FileExistsError):
            prepare(self.db, self.rid, self.out)
        with self.assertRaisesRegex(ValueError, "verificationHistory"):
            open_review(self.root, self.db, str(self.out), True)

    def test_a_recheck_preserves_original_and_requires_new_conclusions(self):
        original = self.db.get(self.rid)
        v2 = original["scenarios"]["journey"]["v2"]
        row = dict(id="stock-boundary", pr="P", title="Quantity",
                   head=v2["revisions"]["P"].split("..")[1], method="Requirement review",
                   outcome="decision", evidence="A buyer can order the last item. Scope is undecided.")
        v2["verificationHistory"] = [row]
        previous = self.db.save(original, bundle_metadata(original))
        self.assertEqual(prepare(self.db, previous, self.out), 1)
        self.assertEqual(self.db.get(previous)["scenarios"]["journey"]["v2"]["verificationHistory"], [row])
        copied = load_bundle(self.out)
        self.assertNotIn("verificationHistory", copied["scenarios"]["journey"]["v2"])
        self.assertEqual(json.loads((self.out / TASKS).read_text())["priorHistory"], [row])
        with self.assertRaisesRegex(ValueError, "stock-boundary"):
            check_coverage(self.out, copied, self.db)
        data = copied["scenarios"]
        data["journey"]["v2"]["verificationHistory"] = [dict(row, evidence="Owner decision still needed.")]
        (self.out / "scenarios.json").write_text(json.dumps(data))
        with patch("library.server_url", return_value="http://127.0.0.1:3100/"), patch("builtins.print"):
            open_review(self.root, self.db, str(self.out), True, require_verification=True)
        self.assertEqual(len(self.db.list()), 3)
        self.assertEqual(self.db.get(previous), original)

    def test_a_disproved_candidate_counts_towards_coverage(self):
        prepare(self.db, self.rid, self.out)
        bundle = load_bundle(self.out)
        v2 = bundle["scenarios"]["journey"]["v2"]
        v2["verificationHistory"] = [{"id": "stock-boundary", "pr": "P", "outcome": "ruled-out"}]
        check_coverage(self.out, bundle, self.db)
        v2["verificationHistory"][0]["pr"] = "Q"
        with self.assertRaisesRegex(ValueError, "stock-boundary"):
            check_coverage(self.out, bundle, self.db)

    def test_history_only_candidates_are_materialized_and_required(self):
        original = self.db.get(self.rid)
        v2 = original["scenarios"]["journey"]["v2"]
        v2["verificationHistory"] = [
            {"id": "stock-boundary", "pr": "P", "outcome": "decision"},
            {"id": "old-duplicate", "pr": "P", "outcome": "duplicate",
             "title": "Repeated stock check", "evidence": "Same boundary."},
        ]
        previous = self.db.save(original, bundle_metadata(original))
        self.assertEqual(prepare(self.db, previous, self.out), 2)
        work = json.loads((self.out / TASKS).read_text())
        self.assertEqual([x["id"] for x in work["candidates"]], ["stock-boundary", "old-duplicate"])
        work["candidates"] = []
        work["priorHistory"] = []
        (self.out / TASKS).write_text(json.dumps(work))
        copied = load_bundle(self.out)
        copied["scenarios"]["journey"]["v2"]["verificationHistory"] = [
            {"id": "stock-boundary", "pr": "P", "outcome": "decision"}]
        with self.assertRaisesRegex(ValueError, "old-duplicate"):
            check_coverage(self.out, copied, self.db)

    def test_source_review_protects_removed_active_candidate(self):
        prepare(self.db, self.rid, self.out)
        work = json.loads((self.out / TASKS).read_text())
        work["candidates"] = []
        (self.out / TASKS).write_text(json.dumps(work))
        copied = load_bundle(self.out)
        copied["scenarios"]["journey"]["v2"]["verificationHistory"] = []
        with self.assertRaisesRegex(ValueError, "stock-boundary"):
            check_coverage(self.out, copied, self.db)

    def test_explicit_scenarios_checks_adjacent_worklist_and_restores_spot_check(self):
        original = self.db.get(self.rid)
        original["spotCheck"] = 7
        previous = self.db.save(original, bundle_metadata(original))
        prepare(self.db, previous, self.out)
        copied = load_bundle(self.out)
        copied["scenarios"]["journey"]["v2"]["verificationHistory"] = []
        with patch("library.load_bundle", return_value=copied):
            with self.assertRaisesRegex(ValueError, "stock-boundary"):
                open_review(self.root, self.db, None, True, scenarios=str(self.out / "scenarios.json"))
        copied["scenarios"]["journey"]["v2"]["verificationHistory"] = [
            {"id": "stock-boundary", "pr": "P", "outcome": "decision"}]
        with patch("library.load_bundle", return_value=copied), patch("library.server_url", return_value="http://127.0.0.1/"), patch("builtins.print"):
            open_review(self.root, self.db, None, True, scenarios=str(self.out / "scenarios.json"))
        self.assertEqual(copied["spotCheck"], 7)

    def test_incremental_recheck_keeps_exclusions_and_current_reuse_evidence(self):
        original = self.db.get(self.rid)
        v2 = original["scenarios"]["journey"]["v2"]
        head = v2["revisions"]["P"].split("..")[1]
        history = [
            {"id": "stock-boundary", "pr": "P", "title": "Quantity", "head": head,
             "outcome": "decision", "method": "Requirement review",
             "evidence": "A buyer can order the last item."},
            {"id": "old-ruled", "pr": "P", "title": "Ruled out", "head": head,
             "outcome": "ruled-out", "method": "Code review", "evidence": "The guard rejects the excess item."},
            {"id": "old-duplicate", "pr": "P", "title": "Duplicate", "head": head,
             "outcome": "duplicate", "duplicateOf": "stock-boundary", "method": "Code review",
             "evidence": "Same cause and remedy as the boundary finding."},
        ]
        v2["verificationHistory"] = history
        previous = self.db.save(original, bundle_metadata(original))
        self.assertEqual(prepare(self.db, previous, self.out), 3)
        work = json.loads((self.out / TASKS).read_text())
        self.assertEqual({x["id"] for x in work["candidates"]}, {"stock-boundary", "old-ruled", "old-duplicate"})
        self.assertEqual(work["priorHistory"], history)
        self.assertEqual({x["plan"]["expected"] for x in work["candidates"] if x["id"] in ("old-ruled", "old-duplicate")},
                         {"Record the current outcome and evidence on the pinned head."})
        copied = load_bundle(self.out)
        data = copied["scenarios"]
        data["journey"]["v2"]["verificationHistory"] = [
            {"id": "stock-boundary", "pr": "P", "title": "Quantity", "head": head,
             "outcome": "decision", "method": "Requirement review reused from prior revision",
             "evidence": "Prior revision and scope were requirement-level at the same pin; nothing changed; the product choice remains open."},
            {"id": "old-ruled", "pr": "P", "title": "Ruled out", "head": head,
             "outcome": "ruled-out", "method": "Fresh boundary check on the current head",
             "evidence": "The current guard still rejects the excess item; prior evidence was not relabelled."},
            {"id": "old-duplicate", "pr": "P", "title": "Duplicate", "head": head,
             "outcome": "duplicate", "duplicateOf": "stock-boundary", "method": "Code review",
             "evidence": "Same cause and remedy as the boundary finding."},
        ]
        (self.out / "scenarios.json").write_text(json.dumps(data))
        verified = load_bundle(self.out)
        check_coverage(self.out, verified, self.db)
        data["journey"]["v2"]["verificationHistory"].pop()
        (self.out / "scenarios.json").write_text(json.dumps(data))
        verified = load_bundle(self.out)
        with self.assertRaisesRegex(ValueError, "old-duplicate"):
            check_coverage(self.out, verified, self.db)

    def test_new_worklist_without_source_review(self):
        self.out.mkdir()
        (self.out / TASKS).write_text(json.dumps({"candidates": [{"id": "new", "pr": "P"}]}))
        bundle = {"scenarios": {"journey": {"v2": {"verificationHistory": [
            {"id": "new", "pr": "P", "outcome": "ruled-out"}]}}}}
        check_coverage(self.out, bundle, self.db)


if __name__ == "__main__":
    unittest.main()
