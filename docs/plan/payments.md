# Payments: what exists and what is open

## What the code does today
- Money moves in one direction only: EcoPlus owes **cash to business sellers** who chose "cash" for a pickup. Citizens earn points only (loyalty card, no redemption in the MVP).
- At weighing, `weighing_records.payout` = weighed kg x current buy price of the material. Points sellers get no payout.
- An admin hands the cash over and marks it paid (`POST /admin/payouts/:weighingId/pay`). The claim is one conditional update, so it cannot be paid twice (409), it is audited (`payout_paid`) and the business is notified.
- The business sees its statement (`GET /me/payouts`: due and paid). Admin lists unpaid and paid payouts with totals.
- Factories pay EcoPlus through `invoices` (factory orders), marked paid by an admin. EcoPlus pays suppliers through `supplier_contracts` and `supplier_payments`.
- Every weighing now has a read-only **receipt** (`GET /receipts`, `RC-000123`, QR payload `ecoplus://receipt/RC-000123`). It is derived from the weighing, so it always equals the weighed value and cannot be edited.

## What is not built (no online payment at all)
- Nothing is collected online. Payout is "admin gives cash and presses paid". No card, wallet, bank transfer or Fawry.
- No payout request or schedule from the business side, no payment method on file, no receipt PDF.

## Questions for the team (answers decide the next module)
1. Who pays whom for a business pickup: EcoPlus pays the café per kg (current model), or the café pays for the pickup service, or both depending on the material?
2. How is the payout delivered: cash by the driver at pickup, cash at the warehouse, bank transfer, or a wallet (InstaPay, Vodafone Cash)?
3. Is payment per pickup, or a monthly statement (fits the monthly fixed supply idea)?
4. If the weight at the customer and at the warehouse differ, which one is paid? (Today only one weighing exists per shipment.)
5. Do we need a PDF receipt with the commercial register number for accounting?

Feasibility numbers stay placeholders until real quotes exist.
