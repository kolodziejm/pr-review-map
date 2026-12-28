#!/usr/bin/env python3
"""Build a synthetic guided review locally. Requires Python 3 and Git."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"


def build(work):
    repo = work / "repo"
    repo.mkdir()
    env = {
        "PATH": os.environ.get("PATH", os.defpath),
        "HOME": str(work),
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_AUTHOR_NAME": "Example",
        "GIT_AUTHOR_EMAIL": "example@example.invalid",
        "GIT_COMMITTER_NAME": "Example",
        "GIT_COMMITTER_EMAIL": "example@example.invalid",
        "PYTHONDONTWRITEBYTECODE": "1",
    }

    def run(*args, cwd=work):
        return subprocess.run([str(a) for a in args], cwd=cwd, env=env, check=True,
                              capture_output=True, text=True).stdout.strip()

    def git(*args):
        return run("git", *args, cwd=repo)

    def script(name, *args):
        return run(sys.executable, "-B", SCRIPTS / name, *args)

    git("init", "-q", "-b", "main")
    source = repo / "limit.ts"
    source.write_text("export function allow(qty: number, stock: number) {\n  return qty > 0;\n}\n")
    git("add", ".")
    git("commit", "-qm", "Initial quantity check")
    git("checkout", "-qb", "stock-limit")
    source.write_text("export function allow(qty: number, stock: number) {\n  return qty > 0 && qty <= stock;\n}\n")
    git("add", ".")
    git("commit", "-qm", "Limit quantity to available stock")
    graph, diffs = work / "graph.json", work / "diffs.json"
    script("build_graph.py", "--out", graph, "--pr", "P", repo, "main...stock-limit", "--name", "P", "Stock limit", "--no-manifest")
    script("gen_diffs.py", "--graph", graph, "--out", diffs, "--pr", "P", repo, "main...stock-limit", "--strict", "--no-manifest")
    pr = json.loads(graph.read_text())["prs"][0]
    narrative = work / "narrative.html"
    narrative.write_text('<header><h1>Stock limit</h1></header><section id="brief"><h2>What changes</h2><p>Checkout rejects quantities above stock.</p></section>\n<!-- review-map:graph -->\n<section><h2>Review notes</h2><p>Check the quantity boundary.</p></section>\n')
    plan = {
        "surface": "Local test environment",
        "setup": "Use a test with stock set to 3.",
        "steps": ["Call allow with quantity 3 and stock 3.", "Repeat with quantity 4 and stock 3."],
        "expected": "The first call returns true and the second returns false.",
        "evidence": "Record both returned values.",
        "limit": "The code was inspected. The boundary has not been run.",
    }
    data = {
        "overview": "Checkout now rejects quantities greater than the available stock.",
        "journey": {
            "prs": {"P": {
                "short": "Stock limit", "group": "Checkout", "goal": "Prevent orders above stock.",
                "source": "Code diff", "evidence": "The guard compares quantity with stock.",
                "fit": "The server enforces the limit.", "before": "Any positive quantity was accepted.",
                "after": "Positive quantities must also fit available stock.",
                "focus": ["Does ordering exactly the available stock still work?"],
                "layers": [{"label": "Quantity check", "file": "P:limit.ts", "detail": "Compares quantity with stock."}],
                "examples": [{"title": "Over stock", "input": "A buyer requests 4 of 3 items.",
                              "before": "The guard accepts 4.", "after": "The guard rejects 4."}],
            }},
            "v2": {
                "revisions": {"P": pr["base"] + ".." + pr["tip"]},
                "checks": [{"story": 0, "step": 0, "status": "unverified", "rule": "The stock boundary works.",
                            "evidence": "The comparison was inspected but not run.", "findingId": "stock-boundary",
                            "verificationPlan": plan}],
                "cases": [{"story": 0, "input": "Order 4 when stock is 3.", "before": "Accepted",
                           "after": "Rejected", "steps": [0]}],
                "reader": {"relations": [], "chapters": [{
                    "story": 0, "pr": "P", "context": "A buyer chooses a quantity at checkout.",
                    "problem": "A buyer could request more than the store has.",
                    "change": "The server checks quantity against available stock.",
                    "exampleTitle": "Four requested, three available", "takeaway": "The guard rejects the excess item.",
                    "primary": 0, "steps": [0], "findingId": "stock-boundary",
                }]},
            },
        },
        "stories": [{"title": "Limit checkout quantity", "summary": "Reject orders above stock.",
                     "rows": [["Quantity", "Any positive value", "At most available stock"]],
                     "why": "The server protects checkout from overselling.",
                     "steps": [{"label": "Check", "title": "Compare quantity with stock",
                                "body": "The guard accepts quantities from 1 through stock.",
                                "ref": "P:limit.ts", "line": 2}], "tests": []}],
        "review": [{
            "id": "stock-boundary", "kind": "Decision", "level": "", "title": "Verify the last available item",
            "body": "The comparison includes the boundary, but no execution is recorded.",
            "ref": "P:limit.ts", "line": 2, "stories": [0], "type": "Technical", "when": "Before merge",
            "recommendation": "Test quantities equal to and above stock.", "why": "An off-by-one error could reject the last item.",
            "effort": "Small", "codeChange": "Add a boundary test.", "verify": "Run the boundary test.",
            "alternatives": [], "examples": [{"title": "Last item", "input": "Order 3 with stock 3.",
                "result": "The comparison should accept the order.", "takeaway": "Confirm the boundary in a test."}],
            "reviewGuide": {
                "question": "Can we verify that ordering exactly the remaining stock succeeds?",
                "request": "Please add a test for 3 of 3 and 4 of 3 items to protect the checkout boundary.",
                "steps": plan["steps"], "expected": plan["expected"],
                "status": "Code reviewed. The boundary test has not been run.", "alternativeRequests": [],
                "context": {
                    "shortTitle": "Last item at checkout", "goal": "A buyer wants to purchase the last 3 items.",
                    "usage": "Normal use", "trigger": "The requested quantity equals the remaining stock.",
                    "evidence": "Code review", "proof": "The guard uses a less-than-or-equal comparison.",
                    "impact": "A boundary error could prevent a buyer from purchasing the last item.",
                    "exampleTitle": "Three items left",
                    "example": [["Request 3 of 3.", "The comparison allows the order."],
                                ["Request 4 of 3.", "The comparison rejects the order."]],
                },
            }, "verificationPlan": plan,
        }],
    }
    scenarios = work / "scenarios.json"
    scenarios.write_text(json.dumps(data))
    out = work / "example.html"
    script("assemble.py", "--graph", graph, "--diffs", diffs, "--narrative", narrative,
           "--title", "Stock limit", "--lang", "en", "--target", "local", "--out", out,
           "--scenarios", scenarios, "--no-manifest")
    script("validate.py", out)
    return out.read_bytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new HTML file to create")
    args = parser.parse_args()
    if args.output.exists() or args.output.is_symlink():
        parser.error("output already exists")
    try:
        with tempfile.TemporaryDirectory(prefix="pr-review-example-") as directory:
            page = build(Path(directory))
        with args.output.open("xb") as output:
            output.write(page)
    except subprocess.CalledProcessError as error:
        parser.exit(1, (error.stderr or error.stdout or str(error)) + "\n")
    except OSError as error:
        parser.exit(1, f"{error}\n")
    print(f"Created {args.output}")


if __name__ == "__main__":
    main()
