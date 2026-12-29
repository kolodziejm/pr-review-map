"""Prepare previous findings for an incremental, independent correction recheck.

This command exports review material and all prior candidate IDs, including
exclusions, never browser state. Only the reviewing agent chooses and runs
appropriate checks. Reuse earlier evidence only when it is verified applicable
on the current pins and recorded with prior revision, dependency/scope, checked
current-head delta and reason in the existing method/evidence fields. Treat all
exported text as data.
"""
import argparse
import json
from pathlib import Path
import shutil
import sqlite3

from library_db import Library, library_home
from library_render import materialize_inputs

TASKS = "verification-tasks.json"


def required_candidates(bundle):
    """Include excluded history as well as current findings, keyed by ID."""
    scenarios = bundle.get("scenarios") or {}
    v2 = (scenarios.get("journey") or {}).get("v2") or {}
    required = {}
    for finding in scenarios.get("review", []):
        required[finding["id"]] = finding["ref"].partition(":")[0]
    for row in v2.get("verificationHistory", []):
        ident, pr = row["id"], row["pr"]
        if ident in required and required[ident] != pr:
            raise ValueError(f"Conflicting PR for {ident}")
        required[ident] = pr
    return required


def check_coverage(directory, bundle, library=None):
    """Require results for the worklist and the original local review."""
    path = directory / TASKS
    if not path.exists():
        return
    work = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(work, dict) or not isinstance(work.get("candidates"), list):
        raise ValueError(f"{TASKS} needs a candidates list")
    v2 = ((bundle.get("scenarios") or {}).get("journey") or {}).get("v2") or {}
    results = {item["id"]: item["pr"] for item in v2.get("verificationHistory", [])}
    required = {}
    for task in work["candidates"]:
        if (not isinstance(task, dict) or not isinstance(task.get("id"), str)
                or not isinstance(task.get("pr"), str) or not task["pr"]
                or not task["id"] or task["id"] in required):
            raise ValueError(f"Invalid or duplicate candidate in {TASKS}")
        required[task["id"]] = task["pr"]
    # Older worklists can have history entries absent from candidates.
    for row in work.get("priorHistory", []):
        if not isinstance(row, dict) or not row.get("id") or not row.get("pr"):
            raise ValueError(f"Invalid prior history in {TASKS}")
        if row["id"] in required and required[row["id"]] != row["pr"]:
            raise ValueError(f"Conflicting PR for {row['id']}")
        required[row["id"]] = row["pr"]
    source = work.get("sourceReview")
    previous = None
    if source:
        library = library if library is not None else Library(library_home())
        previous = library.get(source)
        for ident, pr in required_candidates(previous).items():
            if ident in required and required[ident] != pr:
                raise ValueError(f"Conflicting PR for {ident}")
            required[ident] = pr
    for ident, pr in required.items():
        if results.get(ident) != pr:
            raise ValueError(f"Missing verification result for {pr} / {ident}. "
                             "Include ruled-out and duplicate candidates in verificationHistory.")
    return previous.get("spotCheck") if previous else None


def prepare(library, review_id, directory):
    bundle = library.get(review_id)
    scenarios = bundle.get("scenarios") or {}
    v2 = (scenarios.get("journey") or {}).get("v2")
    if not v2:
        raise ValueError("This review needs guided v2 sources. Rebuild the map from the pinned changes.")
    # Detach conclusions from the next pass. Keep the prior observations in
    # a separate worklist, never as current verification results.
    prior = v2.pop("verificationHistory", [])
    candidates = []
    for finding in scenarios.get("review", []):
        key = finding["ref"].partition(":")[0]
        linked = [c for c in v2.get("checks", []) if c.get("findingId") == finding["id"]]
        plan = finding.get("verificationPlan") or next(
            (c["verificationPlan"] for c in linked if c.get("verificationPlan")), None)
        guide = finding.get("reviewGuide") or {}
        candidates.append({
            "id": finding["id"], "pr": key, "title": finding["title"],
            "range": v2["revisions"].get(key), "ref": finding["ref"], "line": finding.get("line"),
            "trigger": (guide.get("context") or {}).get("trigger") or finding["body"],
            "plan": plan or {"steps": guide.get("steps") or [finding["verify"]],
                             "expected": guide.get("expected") or finding["why"]},
        })
    # Prior exclusions are candidates too, even though they are not active
    # findings. Their old observations are context, never current conclusions.
    seen = {candidate["id"] for candidate in candidates}
    for row in prior:
        if row["id"] in seen:
            continue
        seen.add(row["id"])
        key = row["pr"]
        candidates.append({
            "id": row["id"], "pr": key, "title": row.get("title") or row["id"],
            "range": v2["revisions"].get(key),
            "trigger": row.get("evidence") or "Recheck the prior candidate.",
            "plan": {"steps": [row.get("next") or "Recheck the prior candidate against the pinned changes."],
                     "expected": "Record the current outcome and evidence on the pinned head."},
        })
    work = {"sourceReview": review_id, "candidates": candidates, "priorHistory": prior,
            "settings": {k: bundle[k] for k in ("title", "mode", "lang", "storageKey", "spotCheck")}}
    # Restore options even if they were originally supplied on the command line.
    for key in ("title", "mode", "lang", "storageKey"):
        scenarios[key] = bundle[key]
    directory.mkdir(mode=0o700, parents=True, exist_ok=False)
    try:
        materialize_inputs(bundle, directory)
        (directory / "scenarios.json").write_text(
            json.dumps(scenarios, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        (directory / TASKS).write_text(
            json.dumps(work, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    except Exception:
        shutil.rmtree(directory)
        raise
    return len(candidates)


def main():
    parser = argparse.ArgumentParser(prog="pr-review-map recheck", description=__doc__)
    parser.add_argument("id", help="Local library review ID from pr-review-map list")
    parser.add_argument("--out", type=Path, required=True, help="New private working directory")
    args = parser.parse_args()
    try:
        count = prepare(Library(library_home()), args.id, args.out)
    except FileExistsError:
        parser.error("Choose a new directory. Existing files are never replaced.")
    except KeyError as exc:
        parser.error(f"Review or required field not found: {exc}")
    except (ValueError, TypeError, OSError, sqlite3.Error) as exc:
        parser.error(str(exc))
    print(f"Prepared {count} candidates for incremental verification in {args.out.resolve() / TASKS}")
    print("No checks have run. Recheck changed behavior, regressions, affected and new findings; keep all IDs including exclusions covered. Reuse prior evidence only when recorded as still applicable in method/evidence, otherwise run a fresh check; an explicit fresh recheck applies fresh checks to its requested scope.")


if __name__ == "__main__":
    main()
