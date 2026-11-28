# End-to-end test plan (MOA-264)

Every scenario below is covered by an automated e2e test that runs against a real PostgreSQL database. Run them all:

```
cd apps/backend && npm run test:e2e
```

Last run on `feat/qa-ops`: see the commit's CI result. The "Actual" column says what the automated test checks today; a person still has to walk the manual rows once on staging with the real apps before the pilot (see `scan-device-tests.md` for the phone part).

## Scenarios

| # | Scenario | Steps | Expected | Automated by | Manual on staging |
|---|---|---|---|---|---|
| 1 | Citizen full loop | Scan bag, request pickup, admin plans route, driver starts, driver collects with the handover code, employee weighs, points posted, level updates, citizen is notified | Points = weighed kg x material factor x level multiplier. Ledger row exists. Level changes at the threshold. One notification | `core-flow`, `otp-reward`, `logistics`, `ai-scans` | Yes, with the real apps |
| 2 | Business big load | Business requests a large pickup, employee weighs, part of it is contaminated | Contaminated part rejected with a reason. No points for rejected weight. Cash payout only when the request asked for cash | `qa-scenarios`, `payouts`, `weigh-slips` | Yes |
| 3 | Request created by staff (phone call) | Admin creates a request for a citizen who phoned | Same flow as 1 from the request on. Request is marked as phone channel; repeated call for the same phone does not duplicate the citizen | `core-flow` (staff phone requests) | Yes |
| 4 | Factory order | Factory orders with stock available, with partial stock, then cancels | Reserved stock is released on cancel. Partial order waits for the rest. Invoice only after delivery | `factory-orders`, `admin-stats` | Yes |
| 5 | Admin changes price or level | Admin changes a material price and a level multiplier | Only weighings after the change use the new value. Old rows are untouched | `material-prices`, `qa-scenarios`, `admin-users` | Yes |
| 6 | B2B supplier shipment | Contract, shipment, weigh slip, tolerance check, payment ledger, invoice, profit report | Slip outside tolerance is flagged. Payments never exceed what is owed. Profit report matches the ledger | `supplier-contracts`, `supplier-shipments`, `supplier-tolerance`, `supplier-sale`, `supplier-payments`, `weigh-slips`, `admin-profit` | Yes |
| 7 | AI scan rules | Scan with high and low confidence, with and without a fill level | Below the threshold the user's value is used. No value gives `422 fill_level_required`. Consent gates training export | `ai-scans` | Yes |
| 8 | Impact and alerts | Citizen opens impact (and PDF). Warehouse fills up | CO2 only for materials with a source, labelled an estimate. One admin alert per event | `impact`, `alerts` | Yes |

## Failure cases

| # | Case | Expected | Automated by |
|---|---|---|---|
| F1 | No network in the app | Scan is queued on the phone and sent later; nothing is lost or doubled | Manual only (`scan-device-tests.md`, offline queue) |
| F2 | Expired access token | `401`, the app refreshes once and repeats the call | `qa-scenarios` (token TTL 1s then refresh), `auth` |
| F3 | Wrong handover code | Rejected; the shipment stays waiting (lockout after repeated tries is checked in `otp-reward`) | `logistics`, `otp-reward` |
| F4 | Double submit (weigh twice, request twice) | Second call returns the first result; points posted once | `core-flow`, `factory-orders`, `db-constraints` |
| F5 | Wrong role | `403` | `rbac`, `security` |
| F6 | Rate limit | `429` after the limit | `security` |

## How to record a manual run

Copy the table into a pull request comment or a Linear comment, add `Actual` and `Pass/Fail` per row, name who ran it, on which build and when. Put every failure in `bugs.md` with the steps.
