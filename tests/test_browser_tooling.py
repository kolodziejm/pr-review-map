"""Contracts for the standalone optional browser-check entrypoint."""
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENTRY = ROOT / "scripts" / "check-browser"


class BrowserToolingTests(unittest.TestCase):
    def test_missing_node_skips_cleanly(self):
        self.assertTrue(os.access(ENTRY, os.X_OK), "check-browser is not executable")
        with tempfile.TemporaryDirectory() as directory:
            # Supply only the tools needed by the shell entrypoint.
            tools = Path(directory)
            for tool in ("bash", "dirname"):
                (tools / tool).symlink_to(shutil.which(tool))
            result = subprocess.run(
                [str(ENTRY)], env={"PATH": str(tools)}, text=True, capture_output=True
            )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("pr-review-map browser checks: skipped (node is not installed)", result.stdout)

    @unittest.skipUnless(shutil.which("node"), "Node is not installed")
    def test_missing_chrome_skips_cleanly(self):
        result = subprocess.run(
            [str(ENTRY), "--only", "core,hubs", "--offline"],
            env={**os.environ, "CHROME": ""},
            text=True,
            capture_output=True,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("skipped core: ", result.stdout)
        self.assertIn("pr-review-map browser checks: skipped (nothing could run)", result.stdout)


if __name__ == "__main__":
    unittest.main()
