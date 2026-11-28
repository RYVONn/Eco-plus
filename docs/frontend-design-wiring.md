# Designed screens vs the API (2026-11-28)

The mobile app has two versions of each role. `apps/frontend/lib/roles/*` is the full design; `apps/frontend/lib/features/*` is a small version that always talks to the API. Real (non-demo) sign-ins land on:

| Role | Real sign-in lands on | Designed app |
|---|---|---|
| citizen | `/citizen` = designed app | wired in part |
| business | `/home` = small version (3 tabs) | not wired, shown only to demo accounts |
| driver | `/driver` = designed app | wired |
| employee | `/weigh` = small screen | designed app wired for weigh and stock |
| admin, factory, buyer | `/staff` | designed apps wired for reads |

Method: a search for API calls in each role's `*_logic.dart` and the pages in `*_app.dart`. It shows where a call exists, not that the call works end to end; nothing here was run against a server.

## Per role

| Role | API calls found | What stays local (no call found) |
|---|---|---|
| citizen (1492 lines, 25 pages) | `GET /me/points`, `GET /shipments`; scan screen from `features`; impact page (batch 4) | booking a pickup creates a local shipment; step advance; issue report; addresses; notification and permission switches; contact; delete account |
| business (1403 lines, 28 pages) | `GET /shipments` only | sign-up, branches, agreement, sell flow, wallet, payout, prices, invoices, certificate, team, recurring pickups, support |
| driver | routes, start route, collect with code, proof upload | little |
| employee | materials, shipments, stock, batches, weigh, reject, by-QR | little |
| buyer | catalog, orders list, create order | invoices, payments |
| admin | stats, shipments, orders, audit, impact, alerts, factories | writes (levels, prices, alert settings are in the dashboard app instead) |
| portals (client, factory) | none | everything |

## What this means

- The business role is the biggest gap: its real login shows the small version, and the designed version has almost no API behind it.
- The citizen role shows the design but books pickups locally for real accounts until `POST /pickup-requests` is wired.
- Backend support exists for much of the business side (supplier contracts, shipments, payments, impact PDF, invoices); none of it is called from the designed business screens yet.

## Suggested order

1. Citizen: wire booking (`POST /scans`, `POST /pickup-requests`), shipment detail with the handover code, profile and addresses, notifications.
2. Business: route real business sign-ins to the designed app; wire pickups, impact and PDF, invoices, wallet and payouts to the existing endpoints; hide screens with no backend yet instead of showing sample data.
3. Portals.

Each step is its own branch and pull request.
