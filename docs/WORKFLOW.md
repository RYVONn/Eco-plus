# Workflow

1. Pick a task in Linear (project EcoPlus, `MOA-xxx`).
2. Branch from `main`: `feat/moa-228-vehicles`, `fix/...`, `docs/...`.
3. Commit in small steps. Message: `type(scope): what changed [MOA-228]`.
4. Before the pull request, from `apps/backend`: `npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build`.
5. Open a pull request into `main`. CI must be green. One review before merge.
6. Update the Linear task and, when the data model changed, the "Build status" section of the project document.

Nobody commits directly to `main`, including Claude. Every task, fix and doc change gets its own branch and its own pull request, so the history shows what changed and why.

Branch names: `feat/moa-228-vehicles`, `fix/handover-code-check`, `docs/status-update`, `chore/ci-paths`.

## Branch names

`type/moa-<number>-short-name`, where the number is the Linear issue the branch really solves. Types: `feat`, `fix`, `docs`, `chore`. One issue per branch and one pull request per branch. If a branch ends up solving another issue, rename it before opening the pull request. Delete the branch when its pull request is merged (GitHub can do this automatically: Settings, General, "Automatically delete head branches").

## Branch cleanup (28 Nov 2026)

Safe to delete: every branch whose pull request was merged into `main` (21 of them). The agent that wrote this has no permission to delete remote branches, so the owner runs the command below once. A deleted branch can be restored from its pull request page ("Restore branch") or from the last commit shown here. Then turn on Settings, General, "Automatically delete head branches" so this does not pile up again.

```bash
git push origin --delete $(awk -F'`' '/^\| `/ && /\| [0-9a-f]{9} \|$/ {print $2}' docs/WORKFLOW.md | sort -u)
```

Merged pull requests, last commit of each branch:

| Branch | Last commit |
| --- | --- |
| `chore/moa-198-required-ci-checks` | 34dbe86c1 |
| `chore/moa-252-remove-demo-login` | 61d8acebf |
| `chore/moa-252-vercel-backend` | 61f353b8a |
| `chore/moa-252-vercel-flutter-apps` | 274798c7a |
| `chore/moa-265-security-review` | 8ce9f6955 |
| `docs/moa-196-dev-branch-rules` | 4c22c55c1 |
| `docs/moa-197-docker-compose-readme` | c1b5a71fc |
| `feat/frontend-all-roles` | 7a00055de |
| `feat/moa-213-vercel-blob-uploads` | dd51d2a70 |
| `feat/moa-226-employee-batches-api` | 4b4a1b2d5 |
| `feat/moa-233-firebase-env-credentials` | ea4a774f3 |
| `feat/moa-236-notification-deeplink` | 2fec4af84 |
| `feat/moa-244-admin-users-levels` | 29f094947 |
| `feat/moa-244-dashboard-material-prices` | 489d5eb27 |
| `feat/moa-244-payouts-account-deletion` | 1f5ecc1e0 |
| `feat/moa-247-reporting-views` | fe7dd8781 |
| `feat/moa-249-admin-users-levels-screens` | dd6bd0375 |
| `fix/moa-252-vercel-bootstrap` | 1bd4f5e09 |
| `fix/moa-252-vercel-db-url` | 9a08ef21e |
| `fix/moa-252-vercel-helmet` | ac45c8ed1 |
| `fix/moa-252-vercel-throttler` | 9646ee7e5 |

Kept: these have no pull request and no shared history with `main` (`main` was rebuilt from a snapshot, so Git cannot tell whether they are merged). Most of their work is probably in `main` already. Check one by one, then delete. Several are named after the wrong issue, noted below so the Linear history makes sense.

| Branch | What it holds | State |
| --- | --- | --- |
| `chore/ci-local-check` | Old CI note from the local run | No PR |
| `chore/claude-skills` | AZTEAC skills for Claude | No PR. Check that `.claude/skills` on `main` has them |
| `docs/branch-and-pr-workflow` | Early workflow doc | No PR. Superseded by `docs/WORKFLOW.md` |
| `feat/brand-identity-premium-ui` | Brand, fonts, motion | No PR |
| `feat/moa-208-flutter-app` | Flutter app skeleton | No PR |
| `feat/moa-222-scan-and-register` | Register and scan screens | No PR |
| `feat/moa-225-employee-weighing` | Employee weighing screen | No PR |
| `feat/moa-236-notifications-list` | Notification list screen | No PR |
| `feat/moa-240-factory-orders-invoices` | Factory orders and invoices (backend) | No PR |
| `feat/moa-244-admin-stats` | **Named MOA-244 but holds MOA-243 work** (admin stats, trend charts) | No PR |
| `feat/moa-246-dashboard-admin-data` | **Named MOA-246 but holds MOA-249 and MOA-244 work** (setup page, factories and materials) | No PR |
| `feat/moa-246-dashboard-edit` | **Named MOA-246 but holds MOA-249 work** (enable or disable drivers, vehicles, materials) | No PR |
| `feat/moa-246-dashboard-fleet` | **Named MOA-246 but holds MOA-249 work** (fleet page) | No PR |
| `feat/moa-247-support-otp-reward-fcm` | **Named MOA-247 but holds support mode, phone OTP, cash reward and FCM work** | No PR |
| `feat/moa-248-dashboard` | Dashboard first version | No PR |
| `feat/moa-248-dashboard-charts` | Dashboard overview charts | No PR |

## Branches and protection

- `main`: tested code only. Every task branch is merged into it by pull request.
- `dev`: integration branch, created from `main` and kept equal to it. Use it to try several branches together before they reach `main`. It has the same protection as `main`.
- Both are protected by the ruleset in [.github/rulesets/protect-main-dev.json](../.github/rulesets/protect-main-dev.json): pull request required, no direct push, no force push, no delete, and the CI checks `test`, `flutter (apps/frontend)` and `flutter (apps/dashboard)` must pass.
- Approvals are set to 0 because the team is small and GitHub does not let an author approve their own pull request. Raise `required_approving_review_count` to 1 once a second reviewer is on the repository.

To apply the ruleset: GitHub, Settings, Rules, Rulesets, New ruleset, Import a ruleset, pick the JSON file. Delete the older "Protect main" ruleset afterwards so there is only one.
