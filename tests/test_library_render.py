"""Portable bundle rendering checks, using the synthetic example only."""
import importlib.util
import json
import re
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import library_render as library

spec = importlib.util.spec_from_file_location("example_demo", ROOT / "examples/demo.py")
example = importlib.util.module_from_spec(spec)
spec.loader.exec_module(example)


class LibraryRenderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.folder = Path(cls.temp.name)
        example.build(cls.folder)
        cls.bundle = library.load_bundle(cls.folder, graph=cls.folder / "graph.json")

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_round_trip_and_metadata(self):
        bundle = json.loads(json.dumps(self.bundle))
        metadata = library.bundle_metadata(bundle)
        self.assertEqual(metadata["title"], "Stock limit")
        self.assertEqual(metadata["files"], 1)
        self.assertEqual(metadata["findings"], 1)
        self.assertEqual(metadata["mode"], "self")
        page = library.render_bundle(bundle)
        self.assertIn('id="scenario-data"', page)
        self.assertIn("Last item at checkout", page)
        self.assertNotIn('<script src="https://', page)
        self.assertIn("function hlLoad(l){}", page)
        self.assertNotIn("cdnjs.cloudflare.com/ajax/libs/mermaid", page)
        for code in re.findall(r"<script\b[^>]*>(.*?)</script\s*>", page, re.I | re.S):
            self.assertNotIn("<!--", code)
            self.assertNotRegex(code, r"(?i)</script")

    def test_reject_active_narrative(self):
        for attack in ('<script>alert(1)</script>', '<img src="https://example.invalid/x">',
                       '<a href="javascript:alert(1)">link</a>', '<p onclick="alert(1)">text</p>'):
            bundle = dict(self.bundle, narrative=self.bundle["narrative"] + attack)
            with self.subTest(attack=attack), self.assertRaises(ValueError):
                library.render_bundle(bundle)

    def test_no_source_paths_needed(self):
        bundle = json.loads(json.dumps(self.bundle))
        self.assertNotIn(str(self.folder), json.dumps(bundle))
        self.assertIn("Stock limit", library.render_bundle(bundle))

    def test_invalid_revision_rejected(self):
        bundle = json.loads(json.dumps(self.bundle))
        bundle["scenarios"]["journey"]["v2"]["revisions"] = {}
        with self.assertRaises(ValueError):
            library.render_bundle(bundle)


if __name__ == "__main__":
    unittest.main()
