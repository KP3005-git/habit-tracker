# Bug rules

These apply to every change in this repo, and to the same kind of work on our other projects.

1. Add the `bug` label to the issue and the PR.
2. Every bug fix includes a regression test that fails on `main` and passes on the branch.
3. PRs include 390px phone screenshots.
4. Bug PRs include a one-line post-mortem: root cause, category (offline/sync, data keys, mobile layout, Google Sheets, formula, service worker), and why tests missed it.
5. CI must pass, including unit tests, the production build, and the 390px phone check (no page-level horizontal overflow, no console errors). Tables and other intentional scroll areas are allowed. Network data is mocked so the check does not hit live services.

Tracker: [Bug tracker and prevention plan](https://cursor.com/canvas/store-034aae02-b207-48f2-ade5-31c86b612f3a/25029b30-1686-497a-91de-c987b89dd390).

## Post-mortems

- **#14:** Apps Script rejected `Code.gs` on line 83. Root cause: numeric separators (`45_000`, `1_000_000`) and other ES2020+ syntax (`??`, `?.`) that Node accepts but the Apps Script editor does not. Category: Google Sheets. Tests missed it because the script was only executed in Node, which allows that syntax.
