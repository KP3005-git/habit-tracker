# Bug rules

These apply to every change in this repo, and to the same kind of work on our other projects.

1. Add the `bug` label to the issue and the PR.
2. Every bug fix includes a regression test that fails on `main` and passes on the branch.
3. PRs include 390px phone screenshots.
4. Bug PRs include a one-line post-mortem: root cause, category (offline/sync, data keys, mobile layout, Google Sheets, formula, service worker), and why tests missed it.
5. CI must pass, including unit tests, the production build, and the 390px phone check (no page-level horizontal overflow, no console errors). Tables and other intentional scroll areas are allowed. Network data is mocked so the check does not hit live services.
6. Keep `apps-script/Code.gs` ES2019-compatible (no numeric separators, `??`, `?.`, or other ES2020+ syntax); `test/apps-script.test.js` lints the source so syntax rejected by the Apps Script editor fails locally and in CI.

Tracker: [Bug tracker and prevention plan](https://cursor.com/canvas/store-034aae02-b207-48f2-ade5-31c86b612f3a/25029b30-1686-497a-91de-c987b89dd390).

## Bug log

- **#14 — Apps Script editor rejects `Code.gs` on line 83 (2026-12-02, Google Sheets):** `apps-script/Code.gs` used numeric separators (`45_000`, `1_000_000`), `??`, and `?.`, which the Apps Script editor rejects. *Why tests missed it:* `test/apps-script.test.js` executed `Code.gs` with Node's `vm.runInContext`, which accepts ES2020+ syntax. *Prevention:* Rewrote `Code.gs` to ES2019 syntax and added an ES2020+ source lint in `test/apps-script.test.js`.
