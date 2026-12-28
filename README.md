# PR review map

Turn a pull request, branch or stack into an interactive HTML report. Start with
the intent of each change, work through examples, inspect the real diffs and
copy one set of review comments grouped by pull request and file.

The generator runs locally. A person or a coding agent writes the explanation,
examples and evidence. The reader runs in your browser and needs no account
or hosted review service.

## Try it locally

Use Python 3.11 or newer, Git and Node.js. The Python runtime uses the standard
library. The browser test suite uses Node.js 22 or newer and Chrome or Chromium.

```sh
git clone https://github.com/kolodziejm/pr-review-map.git
cd pr-review-map
./bin/pr-review-map doctor
python3 examples/demo.py example.review.html
```

Open `example.review.html` in your browser. The example uses synthetic data.
For your own review, follow the [authoring guide](GUIDE.md). Start in a separate
working directory for the project you are reviewing. Add this checkout's `bin`
to your PATH or use the absolute path to the command.

```sh
pr-review-map --help
pr-review-map root
pr-review-map guide
pr-review-map build-graph --help
pr-review-map assemble --help
pr-review-map validate /path/to/review.html
```

Use `assemble --target local` for a file you can open directly. Preserve the
inputs in the project's private workspace if you want to refresh it later.
Each HTML file contains a snapshot of the reader at the time of generation.

## Read a report

- **Overview** explains each pull request and any verified connections.
- **Understand** walks through intent, changed behavior and sample data.
- **Findings** shows the user's goal, how a case arises, what was checked
  and the impact if it happens. A simulation proves only what was simulated.
  A verification prompt gives a separate agent steps to close a specific gap.
- **My review** collects editable questions, suggested fixes and alternatives.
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

Use the same release on each computer. Review drafts live in local browser
storage when available. They do not sync across machines, browsers or profiles.
Treat the report, screenshots, manifests and copied notes as source material.
Keep them within the project’s approved environment. The guided reader bundles
its syntax highlighter. Some full-report diagrams and language highlighting
may load libraries from a CDN. GitHub context and posting use the GitHub CLI.
Copying a review does not publish it. Preview any authorized publication with
`post-review --dry-run` and confirm the exact payload before submitting it.

## Development

[Run the Python and browser suites](tests/README.md) from this repository.
They use temporary synthetic repositories. Avoid committing captured reviews.

The app was extracted from
[agent-orchestration at 61f9e10](https://github.com/kolodziejm/agent-orchestration/commit/61f9e10b0131ca576b59c9e8719baeb609bcd0e6).
The bundled [highlight.js license](assets/journey/vendor/LICENSE.highlight.js) is
included with the viewer.
