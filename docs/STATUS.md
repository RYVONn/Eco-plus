# Status (28 Nov 2026)

Source for the numbers below: the last green CI run on `main`. Anything marked "not verified" was written but never run on a real device or service.

## Done

- **Backend (Phases 0 to 3)**: 27 tables, 86 endpoints, 207 automated tests (101 unit, 106 end to end against PostgreSQL). Core flow: register, photo, scan, request, route, driver collects with the handover code, weighing, points ledger, stock, factory catalog, orders with stock reservation, invoices, cash payouts, OTP sign-in, account deletion.
- **Admin side of the backend**: stats, map points, impact, alerts, audit log, support mode, users and levels (with audit), monthly reporting views, admin two-factor sign-in.
- **Mobile app**: one Flutter app with screens for citizen, business, driver, employee, buyer and admin; notification list; tapping a notification opens its shipment. 41 widget tests.
- **Dashboard**: overview, routes, orders, invoices, stock, fleet, setup (factories, materials, levels), users, charts, shipment map. 4 widget tests.
- **GitHub**: repository, CI on every pull request (backend and Flutter), CI badges, `dev` branch, protection ruleset file. Branches merged into `main` are listed for deletion in [WORKFLOW.md](WORKFLOW.md) (owner runs one command).
- **Hosting**: backend on Vercel with Neon. Photo uploads use private Vercel Blob when the token is set.
- **Security**: checklist with Done, Accepted and Open items in [security/CHECKLIST.md](security/CHECKLIST.md). `npm audit` reports 0 problems.

## Needs the owner (cannot be done from code)

| Item | What to do |
| --- | --- |
| Branch protection and team | GitHub, Settings, Rules, import `.github/rulesets/protect-main-dev.json`; add the team as collaborators (MOA-196, 198) |
| Photo uploads in production | Create a Vercel Blob store, set `BLOB_READ_WRITE_TOKEN`, upload one photo (MOA-213) |
| Push notifications | Create the Firebase project, set the three `FIREBASE_*` values and `PUSH_PROVIDER=fcm`, test on a phone; iOS also needs the Apple push setup (MOA-233, 236) |
| Docker | Run `docker compose up --build` once on a machine with Docker and report the result (MOA-197) |
| Admin two-factor | Set `TOTP_ENCRYPTION_KEY` in production and let each admin enrol |
| Real devices | Run the mobile app on an Android and an iOS phone; nobody has done it yet |
| Business track | Quotes, permits, partnership agreement, anchor suppliers. Feasibility numbers in the project document are placeholders until real quotes exist |

## Not done

| Area | What is missing |
| --- | --- |
| Mobile app | Offline mode, notification text in Arabic (the server sends English), batch grade and status editing from the employee app, store release |
| Dashboard | Create staff accounts, switch roles, audit log screen, routes map, export |
| Backend | Password reset and email or phone verification, image resize and EXIF removal, "customer not home", GPS-near check for the driver, Google Routes never tried against the real service, `POST /admin/routes/auto`, report speed target (200 ms on 100 000 rows) not measured |
| Security | Open items in [security/CHECKLIST.md](security/CHECKLIST.md): ownership tests on every endpoint, least-privilege database user, Flutter dependency audit, legal check |
| AI | Phase 4 entirely |
| Pilot | Phase 5: backup drill, load test, real pilot, final report |

## Suggested next steps

1. Do the owner items above; each one unblocks a Linear issue that is waiting in review.
2. Run the mobile app on real phones and fix what breaks.
3. Close the open security items before any real customer data is stored.
4. The business track in parallel: real prices decide whether the model works.
