# Decisions

| Date | Decision | Why |
| --- | --- | --- |
| 2026-10 | Backend: NestJS, Prisma, PostgreSQL 16 | Typed, modular, strong DB guarantees for money-like data (points ledger, stock) |
| 2026-10 | Apps: Flutter (mobile) and Flutter Web (dashboard) | One language for all clients |
| 2026-10 | Hosting: VPS with Coolify | Cheap, self-managed, Docker based |
| 2026-10 | MVP has points but no rewards or redemption | Loyalty-card style first; decide rewards after the pilot |
| 2026-10 | Decision rule: ready at fill 0.6 (household) / 0.4 (business); merge nearby bags at 0.3+ within 150 m | Simple and configurable; tune with pilot data |
| 2026-10 | Monorepo with `apps/backend`, `apps/frontend`, `apps/dashboard` | One place for code, docs and CI |
| 2026-11 | Remove `apps/dashboard`; the admin lives inside the app | One codebase and one deployment instead of two |

Open: Mr. Roshdy's role, real prices and permits, partnership agreement, real FCM push sender.

## Stock reservation uses row locks (MOA-247)

An order locks the in-stock batches of the material (and grade) it asks for with `SELECT ... FOR UPDATE`, in id order, inside the same transaction that reserves them. A second order waits at the lock and then reads what the first one left, so stock is never reserved twice. Weighing locks its shipment row the same way. Tested by "two factories racing for the same stock" in `apps/backend/test/factory-orders.e2e-spec.ts`.

## Monthly reports are plain views (MOA-247)

Monthly kilograms by material and accepted/rejected counts are plain SQL views over `weighing_records`, not materialised views. At the volumes of the MVP an index on `weighedAt` is enough and nothing has to be refreshed. Revisit with a materialised view and a nightly refresh if a month range gets slow. The "under 200 ms on 100 000 rows" target has not been measured yet.

## Auto-assign only picks a nearby driver with a fresh position (MOA-229)

Auto-assign used the last position a driver ever sent, with no age or distance limit, and kept drivers never seen as candidates. A pickup in Cairo could go to a driver last seen in Ismailia. Now a driver is eligible only within `AUTO_ASSIGN_MAX_KM` (30 by default) and with a position at most `AUTO_ASSIGN_POSITION_MAX_HOURS` (12) old; otherwise the shipment waits for an admin. The driver app reports its position every 60 s while open, so a free driver stays eligible. Both limits are placeholders until real routes show the right radius.

## Codes by email only, no SMS and no phone sign-in (2026-12-05)

Phone sign-in codes and SMS reset codes were removed. A code is only used for password reset and goes to the account's email through the n8n webhook, which works and costs nothing. Sign-up now needs an email and sends a welcome message to it (a failed send never blocks sign-up); the phone is kept as an optional contact. The email is not verified yet: a typo is only noticed when the welcome message or a reset code never arrives. Accounts made with a phone and a password still sign in with them, but cannot reset the password until an email is added.

Why: in Egypt an SMS needs a paid provider, a registered sender ID (about 3 weeks, with company documents) and costs per message, and nothing of that exists yet. A phone used as a gateway breaks the operators' rules. SMS can be added after launch behind the same webhook (`channel: "sms"`).

## A new pickup is offered to every driver nearby, the first to accept gets it (MOA-229)

With `AUTO_ASSIGN_DRIVERS` off (the default, and the production value) a new pickup waited for an admin and no driver saw it. Now `GET /driver/offers` lists the pickups still waiting within `AUTO_ASSIGN_MAX_KM` of the driver's recent position (nearest first, with material, estimated kg and distance, nothing about the customer), and `POST /driver/offers/:shipmentId/accept` takes one. The first accept wins: the update only succeeds while the shipment is `created`, so the others get `409 taken`. The accepted pickup joins the driver's open route today, or a new route, and the customer is notified with the driver's first name and the handover code. Drivers in range also get an in-app notification when a pickup is created. A driver who never shared a position sees `locationNeeded`. Auto-assign by nearest driver still works when the flag is on. Admins can still build routes by hand.
