# PR review map

Turn a pull request, branch or stack into an interactive HTML report. Start with
the intent of each change, work through examples, inspect the real diffs and
copy one set of review comments grouped by pull request and file.

The app runs locally. A person or a coding agent writes the explanation,
examples and evidence. A SQLite library keeps source bundles, review drafts, notes and progress on
this computer.

## Try it locally

Use Python 3.11 or newer and Git. The browser test suite uses Node.js 22 or
newer and Chrome or Chromium.

```sh
git clone https://github.com/kolodziejm/pr-review-map.git
cd pr-review-map
./bin/pr-review-map doctor
python3 examples/demo.py example.review.html
./bin/pr-review-map open
```

The example generator produces a synthetic HTML snapshot and refuses to
overwrite an existing file. Open that file directly to try the reader. To add
a report to the local library, use its raw source directory or explicit inputs.

```sh
pr-review-map open /path/to/review-inputs
pr-review-map open /path/to/review-inputs --require-verification --no-open
pr-review-map open --graph /path/to/graphs.json --diffs /path/to/diffs.json \
  --narrative /path/to/narrative.html --scenarios /path/to/scenarios.json \
  --title "Checkout review" --mode review --no-open
pr-review-map list --json
pr-review-map open REPORT_ID
pr-review-map export REPORT_ID --out review.html
pr-review-map status
pr-review-map stop
```

Add this checkout's `bin` to your PATH or use the absolute path to the command.
`open` starts or reuses the loopback server and opens the browser. With
`--no-open` it prints the URL without launching a browser, which is useful
for agents. The library stores source data under
`${XDG_DATA_HOME:-~/.local/share}/pr-review-map/library`. Set
`PR_REVIEW_MAP_HOME` to choose another local directory.

For authoring, optional inputs and the legacy standalone commands, follow the
[authoring guide](GUIDE.md). Import raw inputs rather than an old HTML report.
The app has no remote synchronization.

## Verify findings before review

The companion skill starts with one comprehensive independent review and asks
agents to try to disprove each candidate before building the map. The app checks
that every listed candidate, including exclusions, has an outcome and evidence
on the reviewed revision. Confirmed issues, existing behavior, product decisions
and unresolved risks stay visible. Disproved and duplicate claims stay in a
collapsed history. A review can have zero active findings.

Correction rounds are incremental: review changed behavior, regressions,
affected findings and new findings only, without an automatic broad reset. An
earlier check may be reused only when verified applicable on current pins and
recorded in `method`/`evidence` under the reuse rule; uncertainty, stale
evidence, changed dependencies or an explicit fresh recheck require fresh checks
within the requested scope. Explicit full reviews rerun the comprehensive review.

To revisit a saved guided review, give the agent the review ID from
`pr-review-map list --json` and ask it to recheck the findings. The
[`recheck` workflow](references/verification-first.md) prepares a private
worklist and the original source inputs. Agents run the checks and import
the updated directory with `--require-verification`. The app never runs
project code on its own. Earlier reports and local drafts remain accessible.

## Read a report

- **Overview** explains each pull request and any verified connections.
- **Understand** walks through intent, changed behavior and sample data.
- **Findings** shows the user's goal, how a case arises, what was checked
  and the impact if it happens. A simulation proves only what was simulated.
  A verification prompt gives a separate agent steps to close a specific gap.
- **My review** collects editable questions, suggested fixes, explanation requests and alternatives.
  Save for later, Dismiss and private notes stay out of the copied Markdown.
- **Full report** opens the detailed graph, diff workspace, tests and review tools.

See the [finding format](references/decision-guide.md) and
[scenario schema](references/scenarios.md) for the authoring contracts.
Older reports and manifests can omit the new context fields.

## Use with a coding agent

The [companion skill](https://github.com/kolodziejm/agent-orchestration/tree/main/skills/pr-review-map)
pins a release for Codex, Claude Code, OpenCode, Antigravity, Pi and OMP.
The same user can share a single installation across harnesses. The app
can also be run directly without installing any agent configuration.

Use the same release on each computer. Library entries, drafts and progress
do not sync across machines. Identical bundles reopen the existing review.
Changed inputs create a distinct snapshot. Treat the report,
screenshots, manifests and copied notes as source material. Keep them within
the project’s approved environment. Library views and exported snapshots use
bundled highlighting and make no CDN requests. Mermaid source is visible in
offline full reports. Legacy `assemble --target local` pages may load CDN
assets. GitHub context and posting use the GitHub CLI when explicitly invoked.
Copying a review does not publish it. Preview any authorized publication with
`post-review --dry-run` and confirm the exact payload before submitting it.

## Development

[Run the Python and browser suites](tests/README.md) from this repository.
They use temporary synthetic repositories. Avoid committing captured reviews.

The app was extracted from
[agent-orchestration at 61f9e10](https://github.com/kolodziejm/agent-orchestration/commit/61f9e10b0131ca576b59c9e8719baeb609bcd0e6).
The bundled [highlight.js license](assets/journey/vendor/LICENSE.highlight.js) is
included with the viewer.
