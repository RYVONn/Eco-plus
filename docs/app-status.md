# Flutter apps: status (2026-11-28)

1. `apps/frontend` (mobile and web, one app with every role including admin, `flutter analyze` clean, tests pass on Flutter 3.47.7). There is no separate dashboard app.
2. Live against the API (real accounts): login, register, phone login, bag scan with camera, pickup request, shipment list and detail with handover code, notifications, driver routes, employee weighing, staff screens; the dashboard's overview, shipments, routes, orders, invoices, users and levels, fleet, setup, map and stock.
3. Preview only (sample data, accounts with a negative id): the `*-preview` routes for citizen, business, buyer, admin, driver, and the client and factory portals.
4. Citizen role sign-in lands on `/citizen` (`roles/citizen`), which has only partial API wiring; business sign-in lands on `/home` (`features/citizen/citizen_shell.dart`).
5. New in this batch (written without a Flutter SDK, still to be checked on a real machine): real impact screens for citizens and businesses (with PDF), and an alert settings page in the dashboard.
6. Not built: a monthly kg bar chart and the shareable impact certificate from the design spec.
7. Release: Android signing and the guide are in `docs/release/release-guide.md`; icon, splash, crash reporting, privacy text and the iOS account are open.
8. Push notifications: code exists, Firebase config files are not in the repository, so push does not work yet.
9. Dashboard has no Android or iOS project and does not need one.
10. Languages: Arabic and English in both apps; the PDF statement is English only.
