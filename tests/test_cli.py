"""Exercise the published command from a different working directory."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "bin" / "pr-review-map"


class CommandTest(unittest.TestCase):
    def run_cli(self, *args):
        with tempfile.TemporaryDirectory(prefix="map project ") as folder:
            return subprocess.run([sys.executable, "-B", CLI, *args], cwd=folder,
                                  text=True, capture_output=True, timeout=15)

    def test_release_and_guide(self):
        self.assertEqual(self.run_cli("root").stdout.strip(), str(ROOT))
        self.assertEqual(self.run_cli("guide").stdout, (ROOT / "GUIDE.md").read_text())
        version = (ROOT / "VERSION").read_text().strip()
        self.assertEqual(self.run_cli("--version").stdout.strip(), "pr-review-map " + version)

    def test_dispatch_and_rejection(self):
        for command in ("open", "list", "export", "status", "stop", "assemble", "validate", "refresh", "gen-diffs", "build-graph",
                        "chunks", "screens", "pr-context", "review-tools", "post-review"):
            with self.subTest(command=command):
                result = self.run_cli(command, "--help")
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("usage:", result.stdout)
        self.assertNotEqual(self.run_cli("../scripts/assemble", "--help").returncode, 0)
        self.assertNotEqual(self.run_cli("validate", "missing.html").returncode, 0)
