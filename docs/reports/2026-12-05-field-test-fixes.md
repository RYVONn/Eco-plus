# Field test fixes, 4 to 5 December 2026

Fixes from the first test with friends on the Firebase App Distribution build. Linear refused new issues (free limit), so the work is recorded as comments on MOA-235, MOA-225, MOA-229 and MOA-268.

| PR | Change |
|---|---|
| #91 | Driver finishes the shift on the server; stop shows photo, material, fill, estimated kg |
| #92 | The scan uses the model's fill level when confidence is at least 0.8 |
| #93 | Accounts are found by phone in the 01..., +20..., 20... and 0020... forms |
| #94 | Weigh later from a list, scan the shipment code, material preselected, clear input errors |
| #95 | Citizen status refreshes every 10 s; dashed line to the driver until the road loads |
| #96 | Bag photos load with the sign-in token |
| #97 | Admin pickup detail shows the photo, AI type, fill, note and code |
| next | Auto-assign only picks a nearby driver with a fresh position (MOA-229) |

## Lessons (Wiki entries)

**n8n Send email fails with `535 5.7.8 Authentication failed` (EAUTH).** The SMTP credential `STMP support account azteac` is shared with another workflow and the server rejects its password. Fix the password in the n8n credential; the code is not at fault. Until then OTP by email does not arrive. The SMS branch has no provider (`SMS_PROVIDER_URL` unset), so phone OTP does not arrive either.

**Photos show blank in the app.** `GET /uploads/:name` needs a login; `Image.network` sends none. Fetch with the access token (`AuthPhoto`).

**Vercel Hobby: "Deployment rate limited, retry in 24 hours".** Every merge to `main` deploys; many small PRs in a day hit the limit and the backend stays on old code. Batch merges, or upgrade.

**`git` says `gitfile does not point to a valid repository`.** The folder was a worktree of another clone; deleting that clone broke it. Re-clone, and keep one real clone.

## Still open

- Vercel deployments blocked, so backend changes from #91, #93 and the assignment fix are not live.
- n8n SMTP password and an SMS provider for OTP.
- Rotate the Neon database password and the n8n webhook token (they were shown in chat).
- Push notifications (`PUSH_PROVIDER=none`).
- AI: real labelled photos, none yet for `mixed`.
