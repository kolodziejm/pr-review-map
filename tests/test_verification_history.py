"""Synthetic verification history contracts and embedded validation."""
import copy
import importlib.util
import json
from pathlib import Path
import sys
import subprocess
from unittest.mock import patch, Mock
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import scenarios
import library_render

spec = importlib.util.spec_from_file_location("example_demo", ROOT / "examples/demo.py")
example = importlib.util.module_from_spec(spec)
spec.loader.exec_module(example)


class HistoryTests(unittest.TestCase):
    def setUp(self):
        self.graph = {"prs": [{"key": "P", "base": "12345678", "tip": "abcdef12"},
                              {"key": "Q", "base": "87654321", "tip": "fedcba98"}]}
        self.revisions = {"P": "12345678..abcdef12", "Q": "87654321..fedcba98"}
        self.review = [
            {"id": "confirmed", "ref": "P:limit.ts", "kind": "Risk"},
            {"id": "old", "ref": "P:limit.ts", "kind": "Risk"},
            {"id": "choice", "ref": "P:limit.ts", "kind": "Decision"},
            {"id": "unknown", "ref": "P:limit.ts", "kind": "Risk", "verificationPlan": {"steps": ["Check"]}},
            {"id": "blocked", "ref": "P:limit.ts", "kind": "Risk"},
        ]
        self.checks = [{"findingId": "blocked", "status": "unverified", "verificationPlan": {"steps": ["Check"]}}]
        self.history = [
            dict(id=i, pr="P", title="Candidate", outcome=o, method="Code review",
                 evidence="Inspected the changed line.", head="abcdef12")
            for i, o in [("confirmed", "confirmed"), ("old", "pre-existing"), ("choice", "decision"),
                         ("unknown", "inconclusive"), ("blocked", "blocked"),
                         ("dismissed", "ruled-out"), ("repeated", "duplicate")]
        ]
        self.history[1].update(base="12345678", comparison="The base has the same behavior.")
        self.history[3]["next"] = "Run the boundary test."
        self.history[4]["next"] = "Obtain the test fixture."
        self.history[6]["duplicateOf"] = "confirmed"

    def validate(self, history=None, review=None, checks=None):
        return scenarios._verification_history(self.history if history is None else history,
            self.graph, self.revisions, self.review if review is None else review,
            self.checks if checks is None else checks)

    def test_all_outcomes_and_prefixes(self):
        self.history[0]["head"] = "abcdef1"
        self.assertEqual(self.validate(), self.history)

    def test_incremental_recheck_reuse_and_fresh_rows_stay_on_current_pin(self):
        """This test protects correction rechecks: an unaffected finding can reuse earlier evidence only when method/evidence records the prior revision, dependency/scope, checked current-head delta and reason on the current head; an affected finding records a fresh check; stale heads and missing fields are rejected."""
        history = copy.deepcopy(self.history)
        history[0].update(
            method="Browser test reused from revision 0123abcd (sort store and reload path unchanged)",
            evidence="On 0123abcd selecting newest first and reloading reopened oldest first. Current-head delta 0123abcd..abcdef12 changes only src/save-request.ts, outside the sort store and reload path; dependency and scope are unchanged, so the prior result still applies to abcdef12.",
        )
        history[4].update(
            method="Fresh browser test on abcdef12 after the save request dependency changed",
            evidence="Traced src/save-request.ts at abcdef12 after that dependency changed: the selected order field is still omitted, unlike the pinned base. Prior evidence was not reused.",
        )
        self.assertEqual(self.validate(history), history)
        history[0]["head"] = "0123abcd"
        with self.assertRaises(ValueError):
            self.validate(history)
        history[0]["head"] = "abcdef12"
        history[0]["method"] = ""
        with self.assertRaises(ValueError):
            self.validate(history)

    def test_reject_invalid_entries(self):
        changes = [
            (0, {"pr": "Q"}), (0, {"head": "fedcba98"}), (0, {"head": "ABCDEF12"}),
            (0, {"id": "unknown"}), (0, {"outcome": "decision"}), (1, {"base": "87654321"}),
            (1, {"comparison": ""}), (3, {"next": ""}), (4, {"next": ""}),
            (5, {"id": "confirmed"}), (6, {"duplicateOf": "repeated"}),
            (6, {"duplicateOf": "missing"}), (6, {"duplicateOf": "dismissed"}),
            (0, {"duplicateOf": "choice"}), (0, {"unexpected": True}),
        ]
        for index, patch in changes:
            history = copy.deepcopy(self.history)
            history[index].update(patch)
            with self.subTest(index=index, patch=patch), self.assertRaises(ValueError):
                self.validate(history)

    def test_revisions_cannot_match_only_the_candidate_prefix(self):
        for revision in ("12349999..abcdef12", "12345678..abcd9999"):
            self.revisions["P"] = revision
            self.history[0]["head"] = "abcd"
            with self.subTest(revision=revision), self.assertRaisesRegex(ValueError, "revisions.P"):
                self.validate()

    def test_base_and_comparison_are_paired(self):
        for fields in ({"base": "12345678"}, {"comparison": "Same behavior."}):
            history = copy.deepcopy(self.history)
            history[0].update(fields)
            with self.subTest(fields=fields), self.assertRaisesRegex(ValueError, "base and comparison"):
                self.validate(history)

    def test_missing_active_and_unresolved_plan(self):
        with self.assertRaises(ValueError):
            self.validate(self.history[1:])
        self.review[3].pop("verificationPlan")
        with self.assertRaises(ValueError):
            self.validate()
        self.review[3]["verificationPlan"] = {"steps": ["Check"]}
        self.checks.clear()
        with self.assertRaises(ValueError):
            self.validate()

    def test_zero_active(self):
        history = [self.history[5]]
        self.assertEqual(self.validate(history, [], []), history)

    def test_embedded_round_trip_and_tamper(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            example.build(folder)
            source = json.loads((folder / "scenarios.json").read_text())
            graph = json.loads((folder / "graph.json").read_text())
            diffs = json.loads((folder / "diffs.json").read_text())
            v2 = source["journey"]["v2"]
            pr = graph["prs"][0]
            common = {"pr": "P", "method": "Code review", "evidence": "Read the guard.", "head": pr["tip"]}
            v2["verificationHistory"] = [
                dict(common, id="stock-boundary", title="Boundary decision", outcome="decision"),
                dict(common, id="not-a-risk", title="Other candidate", outcome="ruled-out"),
                dict(common, id="same-issue", title="Repeat", outcome="duplicate", duplicateOf="stock-boundary")]
            payload = scenarios.prepare(source, graph, diffs, "Example", "example")
            scenarios.validate_embedded(payload, graph, diffs, "self")
            # Real Git-generated graph revisions may be abbreviated while
            # authored evidence records longer commit IDs.
            full_base = subprocess.check_output(
                ["git", "-C", str(folder / "repo"), "rev-parse", "main"], text=True).strip()
            full_tip = subprocess.check_output(
                ["git", "-C", str(folder / "repo"), "rev-parse", "stock-limit"], text=True).strip()
            original_revision = v2["revisions"]["P"]
            v2["revisions"]["P"] = full_base + ".." + full_tip
            source["review"][0].update(kind="Risk", level="Medium")
            v2["verificationHistory"][0].update(outcome="pre-existing", head=full_tip, base=full_base,
                                                comparison="The base guard also accepts the last item.")
            full_payload = scenarios.prepare(source, graph, diffs, "Example", "example")
            self.assertEqual(full_payload["journey"]["outdated"], [])
            scenarios.validate_embedded(full_payload, graph, diffs, "self")
            source["review"][0].update(kind="Decision", level="")
            v2["verificationHistory"][0].update(outcome="decision", head=pr["tip"])
            v2["revisions"]["P"] = original_revision
            del v2["verificationHistory"][0]["base"], v2["verificationHistory"][0]["comparison"]
            (folder / "scenarios.json").write_text(json.dumps(source))
            bundle = library_render.load_bundle(folder, graph=folder / "graph.json")
            page = library_render.render_bundle(bundle)
            # Edit the inert scenario-data block in the generated HTML.
            import re
            match = re.search(r'(<script type="application/json" id="scenario-data">)(.*?)(</script>)', page, re.S)
            self.assertIsNotNone(match)
            embedded = json.loads(match[2])
            embedded["journey"]["v2"]["verificationHistory"][0]["head"] = "00000000"
            tampered = page[:match.start(2)] + json.dumps(embedded).replace("<", r"\u003c") + page[match.end(2):]
            output = folder / "tampered.html"
            output.write_text(tampered)
            result = subprocess.run([sys.executable, "-B", str(ROOT / "scripts/validate.py"), str(output)],
                                    capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("verificationHistory", result.stdout + result.stderr)
            payload["journey"]["v2"]["verificationHistory"][0]["head"] = "00000000"
            with self.assertRaises(ValueError):
                scenarios.validate_embedded(payload, graph, diffs, "self")
            # A zero-finding report can retain a history of ruled-out candidates.
            source["review"] = []
            v2["checks"] = []
            v2["verificationHistory"] = [dict(common, id="not-a-risk", title="Other candidate", outcome="ruled-out")]
            v2["reader"]["chapters"][0].pop("findingId")
            payload = scenarios.prepare(source, graph, diffs, "Example", "example")
            self.assertEqual(payload["journey"]["findings"], [])
            scenarios.validate_embedded(payload, graph, diffs, "self")


    def test_strict_import_rejects_legacy_before_saving(self):
        import library
        db = Mock()
        legacy = {"scenarios": {"journey": {"v2": {}}}}
        with patch.object(library, "load_bundle", return_value=legacy):
            with self.assertRaisesRegex(ValueError, "verificationHistory"):
                library.open_review(Path("."), db, None, True, require_verification=True, graph="graph.json")
        db.save.assert_not_called()

    def test_strict_directory_import_checks_coverage_before_saving(self):
        import library
        db = Mock()
        db.save.return_value = "a" * 32
        bundle = {"scenarios": {"journey": {"v2": {"verificationHistory": []}}}}
        hook = Mock()
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp).resolve()
            (directory / "verification-tasks.json").write_text("{}")
            with patch.object(library, "load_bundle", return_value=bundle), \
                 patch.object(library, "bundle_metadata", return_value={}), \
                 patch.object(library, "server_url", return_value="http://127.0.0.1/"), \
                 patch.dict(sys.modules, {"recheck": Mock(TASKS="verification-tasks.json", check_coverage=hook)}):
                library.open_review(Path("."), db, str(directory), True, require_verification=True)
            hook.assert_called_once_with(directory, bundle, db)
        db.save.assert_called_once_with(bundle, {})


if __name__ == "__main__":
    unittest.main()
