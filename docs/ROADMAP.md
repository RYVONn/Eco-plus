# Roadmap

| Phase | Scope | State |
| --- | --- | --- |
| 0. Foundations | Repo, backend skeleton, schema, migrations, seed, auth, RBAC, Swagger | Done. Docker never run end to end, branch protection ruleset waiting to be imported |
| 1. Core flow | Scan, request, shipment + QR, weighing, points, warehouse, notifications | Done in backend and mobile app. Not tested on real phones |
| 2. Logistics | Vehicles, drivers, routes, stop ordering, merge rule, handover code, device tokens | Done. Real FCM push needs a Firebase project to verify |
| 3. Factory and Admin | Catalog, orders, invoices, admin endpoints, impact report, alerts, audit log, dashboard, factory portal | Done in backend and dashboard. Staff creation and audit log screens missing |
| 4. AI | Dataset, classifier, fill level and contamination, TFLite in the app | Not started |
| 5. Pilot and hardening | E2E plan, security review, backup drill, load test, real pilot, final report | Security review done (open items listed). The rest not started |
| Business track (parallel) | Quotes, permits, partnership agreement, anchor suppliers | Not started; blocks real numbers |

Tasks and sizes: Linear project EcoPlus (MOA-196 and up). Current build state: [STATUS.md](STATUS.md).
