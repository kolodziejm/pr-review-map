# Tests

Run the Python contract tests from the repository root.

```sh
python3 -B -m unittest discover -s tests -v
```

The Python integration tests start a loopback server and create a private
temporary SQLite database. They do not use your personal library.

Run the local library flow in headless Chrome with the network disabled.
It covers imports, filtering, saving a decision and a private note, resuming
after a server restart in a fresh browser profile, and clean HTML export.

```sh
node tests/library-e2e.cjs
```

The browser suite needs Git, Node 22 or newer and Chrome or Chromium. Install the
optional CommonMark test dependency from its lockfile for the full suite.

```sh
npm ci --prefix tests/pr_review_map_browser
./scripts/check-browser
```

Use `./scripts/check-browser --offline` to skip network-dependent checks, or
`--only guided` to run a single suite. Set `CHROME` to select a browser binary.
The runner reports missing optional dependencies and skips affected suites.
