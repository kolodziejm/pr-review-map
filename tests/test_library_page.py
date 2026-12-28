"""Web presentation transforms never alter the portable report or expose active data."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import library_page


class LibraryPageTests(unittest.TestCase):
    def test_scoped_adapter_and_inert_state(self):
        original = """<!doctype html><html><head></head><body>
<script>
function load(k,d){try{var v=localStorage.getItem(KEY+k);return v==null?d:v;}catch(e){return d;}}
function save(k,v){try{localStorage.setItem(KEY+k,v);}catch(e){}}
var STORE=(function(){try{var k=KEY+'probe';localStorage.setItem(k,'1');localStorage.removeItem(k);return true;}catch(e){return false;}})();
</script></body></html>"""
        state = {"review-map:journey:self:test": '{"note":"</script><script>alert(1)</script>&"}'}
        served = library_page.web_page(original, "review id", state, "7", "token")
        config = re.search(
            r'<script type="application/json" id="web-review-config">(.*?)</script>',
            served, re.S,
        ).group(1)
        self.assertNotIn("<", config)
        self.assertEqual(json.loads(config)["state"], state)
        self.assertEqual(json.loads(config)["stateUrl"], "/api/reviews/review%20id/state")
        self.assertIn("window.reviewStore.getItem(KEY+k)", served)
        self.assertIn("window.reviewStore.setItem(KEY+k,v)", served)
        self.assertIn("data-web-library", served)
        self.assertIn('href="/reviews/review%20id/export"', served)
        self.assertIn("localStorage.getItem(KEY+k)", original)
        self.assertNotIn("web-review-config", original)

    def test_report_code_and_screenshot_data_are_preserved(self):
        diff = json.dumps({
            "diff": '+background: url(https://example.com/image.png);\n+@import "https://example.com/a.css";',
            "image": "data:image/png;base64,iVBORw0KGgo=",
            "source": '<script src="https://example.com/source.js"></script>',
        })
        original = ('<html><head></head><body><script type="application/json" id="diff-data">'
                    + diff.replace("</", "<\\/") + '</script></body></html>')
        served = library_page.web_page(original, "one", {}, "0", "token")
        embedded = re.search(
            r'<script type="application/json" id="diff-data">(.*?)</script>', served, re.S
        ).group(1)
        self.assertEqual(json.loads(embedded), json.loads(diff))
        self.assertIn("url(https://example.com/image.png)", embedded)
        self.assertIn("data:image/png;base64,iVBORw0KGgo=", embedded)

    @unittest.skipUnless(shutil.which("node"), "Node is not installed")
    def test_mount_ignores_narrative_elements_with_reserved_ids(self):
        # getElementById deliberately returns the earlier narrative impostor.
        # The mount must select the assembler's typed script blocks instead.
        program = r"""
const vm = require('node:vm'), fs = require('node:fs'), assert = require('node:assert/strict');
const host = {}, frame = {parentElement: host, addEventListener(){}, focus(){}, contentWindow: {}};
const classic = {prepend(){}}, blocks = {
  'script#scenario-data[type="application/json"]': JSON.stringify({title:'x',storageKey:'x',journey:{files:[],prs:[]}}),
  'script#diff-data[type="application/json"]': '{}',
  'script#journey-template[type="application/json"]': JSON.stringify('<script>/*SCRIPT*/</script><!--DATA-->'),
  'script#journey-source[type="text/plain"]': 'trustedSource()'
};
const document = {
  getElementById(id){ return id === 'classic-report' ? classic : {textContent:'attackerSource()'}; },
  querySelector(sel){ return sel === 'iframe#journey-frame' ? frame :
    Object.hasOwn(blocks, sel) ? {textContent:blocks[sel]} : null; },
  createElement(){return {style:{}};}, body:{style:{padding:''}}
};
const context = {document, location:{hash:''}, addEventListener(){}, dispatchEvent(){}, Event:function(){}};
context.window=context;
vm.runInNewContext(fs.readFileSync(process.argv[1], 'utf8'), context);
assert(frame.srcdoc.includes('trustedSource()'));
assert(!frame.srcdoc.includes('attackerSource()'));
"""
        result = subprocess.run(
            ["node", "-e", program, str(ROOT / "assets/journey/mount.js")],
            text=True, capture_output=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_generated_local_report_with_optional_head_and_body(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "example.html"
            result = subprocess.run(
                [sys.executable, "-B", str(ROOT / "examples/demo.py"), str(output)],
                text=True, capture_output=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            original = output.read_text(encoding="utf-8")
            served = library_page.web_page(original, "one", {}, "0", "token")
            self.assertIn("<head>", served)
            self.assertIn("</head><body>", served)
            self.assertIn('data-web-library', served)
            self.assertNotIn('id="web-review-config"', original)
            self.assertIn('id="journey-source"', served)

    def test_requires_complete_document(self):
        with self.assertRaises(ValueError):
            library_page.web_page("<body>not a complete report</body>", "one", {}, "0", "token")
        with self.assertRaises(ValueError):
            library_page.web_page("<html><head></head></html>", "one", {}, "0", "token")


if __name__ == "__main__":
    unittest.main()
