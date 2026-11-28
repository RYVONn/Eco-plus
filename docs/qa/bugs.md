# Bug log (MOA-264)

One row per bug found while testing. Fix it in its own branch, link the pull request, then mark it fixed. A bug is closed only when a test or a repeated manual run proves it.

| ID | Found in | Steps to reproduce | Expected | Actual | Status | Fix |
|---|---|---|---|---|---|---|
| QA-1 | Admin level change (test authoring) | Create a custom level with multiplier 1.5, then weigh | Points use 1.5 | Points users were auto-moved to another level first, and 1.5 broke the rule that multipliers rise with the level | Not a product bug: the test now changes seeded Silver to 1.2 and restores it | `qa-scenarios` |
| QA-2 | Alerts e2e | Back-date a row's `updatedAt` | Row looks 25 hours old | Row stayed recent because the database time zone is Africa/Cairo | Test bug, fixed | `alerts.e2e-spec.ts` |

No product bug is open from the automated run. Manual runs on staging with the real apps have not been done yet; add rows here as they find things.
