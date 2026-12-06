# API reference (summary)

Generated from the controllers by `scripts/gen-docs.py`. Full shapes: Swagger at `/docs` when `SWAGGER_ENABLED=true`.

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/admin/alert-settings` | admin | Every alert rule with its on/off switch, the number in use and the default (from the environment) it falls back to |
| PUT | `/admin/alert-settings/:rule` | admin | Turn a rule on or off and/or change its number. threshold null goes back to the default. Rules: warehouse_capacity, low_stock, shipment_unweighed, route_unfinished, invoice_overdue |
| GET | `/admin/alerts` | admin | Shipments that are not moving and other things to look at |
| POST | `/admin/alerts/run` | admin | Run the alert check now. Admins are notified once per event, never again while the condition stays true |
| GET | `/admin/audit` | admin | Audit log, newest first |
| GET | `/admin/contact-messages` | admin | Messages from the website form, newest first |
| GET | `/admin/impact` | admin | Total kilograms recycled, by material, with a rough CO2 estimate |
| GET | `/admin/levels` | admin | Levels, lowest first |
| PATCH | `/admin/levels/:id` | admin | Change a level. Applies to future points only. Audited |
| POST | `/admin/ops/test-error` | admin | Throws one unexpected error on purpose, to check that it reaches Sentry. Always answers 500 |
| GET | `/admin/payouts` | admin | Cash owed to business sellers (status=unpaid|paid) with the total |
| POST | `/admin/payouts/:weighingId/pay` | admin | Mark a cash payout as paid. Audited; cannot be paid twice |
| POST | `/admin/pickup-requests` | admin, employee | Create a pickup request for a customer who called or wrote on WhatsApp |
| GET | `/admin/points` | admin | Shipment locations and statuses for the map |
| GET | `/admin/reports/ai-accuracy` | admin | AI fill level against weighed kg, per material with a weekly trend. Only bags sized by the AI that were weighed and accepted |
| GET | `/admin/reports/monthly` | admin | Kilograms per material and accepted/rejected weighings per month, from the reporting views |
| GET | `/admin/reports/profit` | admin | Profit per supplier shipment: invoice total minus supplier cost minus transport. Unsold or uncosted shipments are listed as incomplete |
| GET | `/admin/reports/profit.csv` | admin |  |
| GET | `/admin/reports/training-data.csv` | admin |  |
| GET | `/admin/stats` | admin | Daily shipments, kilograms weighed and rejection rate over the last N days |
| POST | `/admin/support-sessions` | admin |  |
| GET | `/admin/users` | admin | Users, search by name, phone or email, filter by role and state |
| PATCH | `/admin/users/:id` | admin | Disable or enable a user, or switch an employee and an admin. Revokes tokens when disabling. Audited |
| GET | `/alerts/cron` | public | For a scheduler (for example Vercel Cron): runs the alert check. Needs "Authorization: Bearer <CRON_SECRET>"; 404 when CRON_SECRET is not set |
| POST | `/auth/2fa/disable` | any logged in | Admin: turn two-factor off with a current code |
| POST | `/auth/2fa/enable` | any logged in | Admin: turn two-factor on with a code from the app |
| POST | `/auth/2fa/setup` | any logged in | Admin: start two-factor setup, returns the secret for an authenticator app |
| POST | `/auth/login` | public | Log in with phone or email and password |
| POST | `/auth/logout` | public | Revoke a refresh token |
| POST | `/auth/otp/request` | public | Send a 6-digit sign-in code by SMS |
| POST | `/auth/otp/verify` | public | Sign in with the SMS code; a new phone number creates a citizen account |
| POST | `/auth/refresh` | public | Exchange a refresh token for a new token pair (the old refresh token stops working) |
| POST | `/auth/register` | public | Create a citizen or business account (staff accounts are created by an admin) |
| GET | `/catalog` | factory, admin | Material that can be ordered now: free stock per material and grade, with price |
| POST | `/contact` | public |  |
| GET | `/driver/routes` | driver | My routes for a day (today by default) with ordered stops |
| POST | `/driver/routes/:id/start` | driver | Start my route (only on its own day, one at a time) |
| GET | `/driver/shifts` | driver | My shift history, newest first: start and end time, vehicle, each stop with customer, collection and weighing. Filter `from`, `to` |
| GET | `/admin/shifts` | admin | Shift history of all drivers with the driver on each; filter `driverId`, `from`, `to` |
| POST | `/driver/stops/:shipmentId/collect` | driver | Mark a stop as collected by typing the customer\'s 6 digit handover code |
| POST | `/driver/stops/:shipmentId/proof` | driver | Attach the photo of a collected bag to its stop |
| GET | `/drivers` | admin | List drivers (admin) |
| POST | `/drivers` | admin | Create a driver account (admin) |
| GET | `/drivers/:id` | admin | One driver (admin) |
| PATCH | `/drivers/:id` | admin | Change licence or status, or deactivate the account (admin) |
| GET | `/factories` | admin | List factories (admin) |
| POST | `/factories` | admin | Add a factory (admin) |
| GET | `/factories/:id` | admin | One factory with its logins (admin) |
| PATCH | `/factories/:id` | admin | Change factory details (admin) |
| POST | `/factories/:id/users` | admin | Create a login for a factory (admin) |
| GET | `/health` | any logged in | Liveness check that also verifies the database connection |
| GET | `/invoices` | factory, admin | Invoices of my factory (admin: all). Unpaid and past due shows as overdue |
| GET | `/invoices/:id` | factory, admin | One invoice |
| POST | `/invoices/:id/pay` | admin | Record a payment (admin) |
| GET | `/leaderboard` | citizen | Top 20 citizens by points (shown as first name and last initial) and my own rank |
| GET | `/material-prices` | admin | Price history, newest first |
| POST | `/material-prices` | admin |  |
| GET | `/material-prices/current` | admin | Buy and sell price of every active material at a date (default now) |
| GET | `/materials` | admin, employee, factory | All material types with price and point factor |
| POST | `/materials` | admin | Add a material type (admin) |
| PATCH | `/materials/:id` | admin | Change price, point factor, name or active flag (admin). Existing orders keep their price |
| DELETE | `/me` | citizen, business |  |
| GET | `/me` | any logged in | The logged-in user with profile and level |
| POST | `/me/device-tokens` | any logged in | Register this phone for push notifications (moves the token if another user had it) |
| DELETE | `/me/device-tokens/:token` | any logged in | Stop push notifications on this phone (call on logout) |
| GET | `/me/impact` | citizen, business | My recycled kg per material and an estimated CO2 saving for a date range. CO2 is left empty for a material whose factor has no cited source |
| GET | `/me/impact/pdf` | business |  |
| GET | `/me/payouts` | business | My cash payouts: items, amount due and amount paid |
| GET | `/me/points` | citizen | My balance, level, progress to the next level and points history |
| PUT | `/me/training-consent` | citizen, business | Allow or stop allowing my scan photos and corrections to be used to train the AI. Off by default |
| GET | `/notifications` | any logged in | My notifications, newest first, with the unread count |
| PATCH | `/notifications/:id/read` | any logged in | Mark one notification as read |
| POST | `/notifications/read-all` | any logged in | Mark all my notifications as read |
| GET | `/orders` | factory, admin | Orders of my factory (admin: all, optional factoryId) |
| POST | `/orders` | factory | Place an order; the stock is reserved at once or the order is refused (factory) |
| GET | `/orders/:id` | factory, admin | One order with items and invoice |
| POST | `/orders/:id/cancel` | factory, admin | Cancel and release the stock (factory: placed only; admin: until dispatched) |
| POST | `/orders/:id/confirm` | admin | Confirm an order (admin) |
| POST | `/orders/:id/deliver` | admin | Mark an order as delivered: batches become sold and the invoice is issued (admin) |
| POST | `/orders/:id/dispatch` | admin | Mark an order as dispatched (admin) |
| GET | `/pickup-requests` | citizen, business | My pickup requests with their shipments |
| POST | `/pickup-requests` | citizen, business | Request a pickup for one of my scans. 201 with a shipment when ready or merged, 200 with decision "wait" when not full enough. |
| GET | `/pickup-requests/:id` | any logged in | One pickup request (owner, admin or employee) |
| PATCH | `/pickup-requests/:id/cancel` | citizen, business, admin | Cancel a request before anything is collected |
| GET | `/routes` | admin | List routes, filter by date, driver or status (admin) |
| POST | `/routes` | admin | Create a route: assign shipments to a driver and vehicle, stops get ordered (admin) |
| DELETE | `/routes/:id` | admin | Cancel a planned route (admin) |
| GET | `/routes/:id` | admin | One route with its stops and handover codes (admin) |
| PUT | `/routes/:id/stop-order` | admin | Set the stop order by hand, planned routes only (admin) |
| DELETE | `/routes/:id/stops/:shipmentId` | admin | Take a shipment off a planned route (admin) |
| GET | `/scans` | citizen, business | My scans, newest first |
| POST | `/scans` | citizen, business | Record a bag: photo URL, material type, fill level and location. A scan from the AI also carries model version, AI fill level, contamination, confidence and the user correction; the AI fill level drives the pickup decision only at or above AI_CONFIDENCE_THRESHOLD |
| GET | `/scans/:id` | any logged in | One scan (owner, admin or employee) |
| GET | `/shipments` | citizen, business, admin, employee | My shipments (staff see all), optional status filter |
| GET | `/shipments/:id` | citizen, business, admin, employee | One shipment (owner, admin or employee) |
| POST | `/shipments/:id/collect` | employee, admin | Mark a shipment as collected (staff, until the driver app exists) |
| POST | `/shipments/:id/weigh` | employee |  |
| GET | `/shipments/by-qr/:code` | employee, admin | Find a shipment from its QR code (employee scan) |
| GET | `/supplier-contracts` | admin | List contracts, newest first |
| POST | `/supplier-contracts` | admin |  |
| GET | `/supplier-contracts/:id` | admin | One contract |
| PATCH | `/supplier-contracts/:id` | admin | Change contract terms or end it (isActive=false) |
| GET | `/supplier-payments` | admin | What we owe suppliers. status: due, paid or overdue (due and past its date) |
| POST | `/supplier-payments/:id/pay` | admin |  |
| GET | `/supplier-shipments` | admin, employee, driver | Supplier shipments, newest first. Admin sees all; employee and driver see their own |
| POST | `/supplier-shipments` | admin, employee |  |
| GET | `/supplier-shipments/:id` | admin, employee, driver | One supplier shipment |
| PATCH | `/supplier-shipments/:id/payable` | admin | Decide the payable weight of a shipment flagged for being over tolerance (basis and reason; audited; once) |
| POST | `/supplier-shipments/:id/sell` | admin |  |
| GET | `/supplier-shipments/:id/slips` | admin, employee, driver | Slips of a supplier shipment |
| POST | `/supplier-shipments/:id/slips` | admin, employee, driver |  |
| GET | `/supplier-shipments/:id/slips/:slipId/file` | admin, employee, driver |  |
| PATCH | `/supplier-shipments/:id/status` | admin, employee, driver | Move a supplier shipment along its states. Weighed states are set by the weigh slips |
| GET | `/uploads/:name` | any logged in |  |
| POST | `/uploads/image` | citizen, business, admin, employee, driver |  |
| GET | `/vehicles` | admin | List vehicles (admin) |
| POST | `/vehicles` | admin | Add a vehicle (admin) |
| PATCH | `/vehicles/:id` | admin | Change a vehicle, or retire it with isActive=false (admin) |
| GET | `/warehouse/batches` | employee, admin | Batches, filter by material, grade and status |
| PATCH | `/warehouse/batches/:id` | employee, admin | Change the grade or status of a batch (not when sold) |
| GET | `/warehouse/stock` | employee, admin | Stock per material and grade, with capacity use and a near-capacity flag (80%) |
