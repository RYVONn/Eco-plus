# Workflow

1. Pick a task in Linear (project EcoPlus, `MOA-xxx`).
2. Branch from `main`: `feat/moa-228-vehicles`, `fix/...`, `docs/...`.
3. Commit in small steps. Message: `type(scope): what changed [MOA-228]`.
4. Before the pull request, from `apps/backend`: `npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build`.
5. Open a pull request into `main`. CI must be green. One review before merge.
6. Update the Linear task and, when the data model changed, the "Build status" section of the project document.

Nobody commits directly to `main`, including Claude. Every task, fix and doc change gets its own branch and its own pull request, so the history shows what changed and why.

Branch names: `feat/moa-228-vehicles`, `fix/handover-code-check`, `docs/status-update`, `chore/ci-paths`.

## Branches and protection

- `main`: tested code only. Every task branch is merged into it by pull request.
- `dev`: integration branch, created from `main` and kept equal to it. Use it to try several branches together before they reach `main`. It has the same protection as `main`.
- Both are protected by the ruleset in [.github/rulesets/protect-main-dev.json](../.github/rulesets/protect-main-dev.json): pull request required, no direct push, no force push, no delete, and the CI checks `test`, `flutter (apps/frontend)` and `flutter (apps/dashboard)` must pass.
- Approvals are set to 0 because the team is small and GitHub does not let an author approve their own pull request. Raise `required_approving_review_count` to 1 once a second reviewer is on the repository.

To apply the ruleset: GitHub, Settings, Rules, Rulesets, New ruleset, Import a ruleset, pick the JSON file. Delete the older "Protect main" ruleset afterwards so there is only one.
