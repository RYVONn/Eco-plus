# Full test pass (28 Nov 2026)

State of `main` at `07f33f0`: backend `test`, `flutter (apps/frontend)` and `flutter (apps/dashboard)` are green in CI. CI has no real database for the Flutter apps, no Docker, no Firebase and no phone. Everything below is what CI cannot cover. Tick each box and note the date.

## 1. Backend on your machine
- [ ] `cd apps/backend && npx prisma migrate deploy` applies all migrations on a clean database.
- [ ] `npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build` all pass.
- [ ] `docker compose up` starts the API and database; `GET /health` answers 200; uploaded files survive a container restart (uploads volume).

## 2. Admin two-factor sign-in (MOA-265)
- [ ] Set `TOTP_ENCRYPTION_KEY` (32 random bytes, base64) in the environment. Never paste it in chat or commit it.
- [ ] An admin enrols, scans the code, and signs in with a code.
- [ ] A code used twice is refused. A wrong code is refused.
- [ ] A citizen or driver cannot reach the admin endpoints.

## 3. Photo uploads (MOA-213)
- [ ] Without `BLOB_READ_WRITE_TOKEN`: upload works and the file lands on local disk.
- [ ] With the token (private Vercel Blob store): upload works, and the photo URL is not public.

## 4. Push notifications (MOA-233, MOA-236)
- [ ] `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` set; the API starts without errors.
- [ ] A weighing sends a push to the citizen's phone.
- [ ] Tapping the push (app closed, in background, and open) opens that shipment.
- [ ] A user with no device token causes no error.

## 5. Core flow on a real phone (one run, all roles)
1. Citizen requests a pickup.
2. Admin plans a route and assigns a driver.
3. Driver starts the route and collects with the customer code. The code is never shown to the driver.
4. Employee weighs. Check: points = weight x material factor x level multiplier, only after the weighing.
5. Weigh the same shipment twice (double tap or retry): points are added once.
6. Business with cash payout: payout is recorded, no points entries.
7. Factory orders material and the stock is reserved; two factories racing for the same stock cannot both win.

## 6. Admin dashboard (MOA-244, MOA-249, MOA-247)
- [ ] Users page: search, change level, deactivate.
- [ ] Setup page: edit the levels and material prices.
- [ ] Monthly report numbers match a hand count for one small month.

## 7. GitHub
- [ ] Import `.github/rulesets/protect-main-dev.json` (Settings, Rules). Then open a test pull request and confirm the three required checks block the merge when red.
- [ ] Settings, General: turn on "Automatically delete head branches".
- [ ] Add team members and check they can open pull requests but not push to `main` or `dev`.

## 8. Before real users
- [ ] Rotate any secret that was ever pasted in chat or a log.
- [ ] Feasibility numbers in the project document are still placeholders until real quotes exist.
- [ ] Run the checklist in `docs/security/CHECKLIST.md` once more on the deployed environment.

Write any failure as a Linear issue with the step number from this file.
