"""Exercise guided detail rendering and editable review decisions without a browser."""
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class ReaderDetailWorkspaceTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node is not installed")
    def test_guided_detail_and_decisions(self):
        result = subprocess.run(
            ["node", str(ROOT / "tests" / "reader-detail-workspace.cjs")],
            cwd=ROOT, text=True, capture_output=True,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
