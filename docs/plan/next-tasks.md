# Next tasks: what I understood and what is still open

Status: draft for Moaz to answer, 2026-12-01. Linear refused new issues (free issue limit), so the plan lives here. Each task says what I understood, what I found in the code, and what I still need from you.

Order I suggest: 1 OTP, 2 Session, 3 Photo storage, 4 Tracking, 5 Invoices, 6 Forgot password, 7 Roles and sign-up, 8 Field role, 9 Scan notes, 10 Guides, 11 Business UI, 12 Monthly supply.

## 1. OTP: make the SMS arrive
- Update 2026-12-05: decided to drop SMS and sign-in by phone code. Codes are only for password reset and go by email (works now through the n8n webhook). Sign-up needs an email. See `docs/decisions/DECISIONS.md`. SMS can come back after launch with a registered sender ID.
- Update 2026-12-02: the backend now sends codes (sign-in and password reset) to one n8n webhook, `docs/n8n/ecoplus-codes-workflow.json` plus `docs/n8n/README.md` is the workflow to import. Codes reach people only after the workflow is active and `SMS_WEBHOOK_URL` and `SMS_WEBHOOK_TOKEN` are set on `ecoplus-api`.
- Understood: you asked for an OTP and nothing came.
- Found: the OTP code exists (request, verify, hash, expiry) but delivery needs `SMS_WEBHOOK_URL` and `SMS_WEBHOOK_TOKEN`. Production has neither, so the code is made and never sent. Not finished.
- Plan: connect SMS (your n8n workflow or a provider that works in Egypt), set the variables, redeploy, test with a real phone. Until then the login screen says the SMS service is not connected.
- Need from you: do you have an SMS provider or a workflow? Daily SMS budget limit?

## 2. Stay signed in and remember the password
- Understood: leaving the app signs you out and you log in again. It should stay signed in, and the device should remember the password.
- Plan: reproduce it, check token lifetimes and the refresh flow, keep the refresh token in secure storage, renew silently. Password remembering uses the system password manager (autofill hints); the app never stores the password.
- Need from you: how long are you away before it signs you out, on web or phone, and what did the app message say?

## 3. Photo storage (Vercel Blob)
- Found: `/uploads/image` returns 500 on production (no `BLOB_READ_WRITE_TOKEN`, read-only disk). That caused "server problem, try later". PR 53 lets the pickup continue without the photo.
- Plan: create a private Blob store, connect it to `ecoplus-api`, redeploy, test a real upload.
- Need from you: a yes to create the store in your Vercel account.

## 4. Live tracking, no Maps section
- Understood: remove the Maps section everywhere. Maps live inside an order: when it is on the way, show Google Maps with the driver moving, the pickup point and "arrives in about N minutes". Picking the pickup place: "Show map" opens at the current location and the person can move the pin. Remove the words OpenStreetMap.
- Needs: driver position updates while a route is active, a latest-position endpoint per shipment, ETA from Google Routes, the Google Maps widget, privacy (only that customer, only while on the way).
- Need from you: Google Cloud billing for the Maps key; OK to drop OpenStreetMap completely (its credit text is a licence requirement only while we use its tiles).

## 5. Invoices and payment tracking
- Understood: every money movement has an invoice, saved forever, with number, QR and short code, visible to the admin and to the owner customer, so we always know where the money went.
- Found: invoices exist only for factory orders (number, total, status, dates). No QR, nothing for pickups, no payment records.
- Plan: QR and verify code on every invoice; payment record (who, method, date, reference); admin page with totals; customer sees only theirs, PDF download; never edit or delete, only void with a reason.
- Need from you: who pays whom in the MVP (rewards are out, citizens get points only)? Payment methods (cash, transfer, InstaPay, wallet)? Does the QR open a public verify page? Company or tax details to print?

## 6. Forgot password by email
- Update 2026-12-02: built as `POST /auth/password/forgot` and `POST /auth/password/reset` (email or phone, 6-digit code, 5 minutes, works once, signs out every device), screen `/forgot` in the app, same n8n webhook as the OTP. Delivery waits for the n8n setup.
- Understood: tap Forgot password, enter the email, get an email, set a new password. You will send your workflow.
- Found: no endpoint exists yet.
- Plan: `POST /auth/forgot-password` (always answers OK), one-time hashed token for 30 minutes, call the email workflow, `POST /auth/reset-password`, sign out old sessions, rate limits.
- Need from you: the workflow (export or webhook URL and fields), reset link or 6-digit code (code is simpler for a mobile app), sender name and address.

## 7. Create account: seller or buyer, types, role rules
- Understood: first choose seller (gives us recyclables) or buyer (buys material). Seller types: individual, café, restaurant, supermarket, shop in a mall, factory, Other (free text). Buyer types: recycling factory, trader, Other. Then written rules per role (citizen, business seller, buyer, field collector, admin), enforced in the API with a test per rule. Privileged roles still wait for admin approval (done in PR 52).
- Need from you: commercial register or tax number for buyers? Can one account be both seller and buyer? Do you have a rules list or should I draft it from the product design?

## 8. One field role: driver + employee
- Understood: the same person drives, weighs at the customer, scans the QR and confirms pickup when the customer gives the handover code.
- Rules that stay: points only from the weighed value in one idempotent transaction; the handover code is never shown to the driver.
- Suggestion: merge the screens, keep the two roles in the database.
- Need from you: weigh at the customer, at the warehouse, or both? Does the warehouse stock employee stay separate?

## 9. Scan notes and AI scope
- Understood: free note on the scan with placeholder text (for example "about 8 kg, two bottles not empty"). The AI will only suggest the fill percentage; the person always chooses the material.
- Plan: `notes` field (about 300 chars) saved with the scan and shown to staff at pickup.
- Need from you: the note is a hint only (weighed value wins). Visible to the customer later or only to staff? Placeholder wording.

## 10. Preparation guides
- Understood: short tips such as empty and rinse the bottle, flatten cartons, keep paper dry, do not mix glass with plastic, shown before the photo step and in a Guides page.
- Need from you: one card per material? Icons? Should I draft the texts in Arabic and English for approval?

## 11. Business (café) shipments UI
- Understood: the business shipment screens look weak; they should match the citizen app, with tracking, live map and invoices.
- Plan: I list what is wrong with screenshots, propose a layout, you approve, I build.
- Need from you: which screens bother you most, and any reference app.

## 12. Monthly supply agreements
- Understood: a supplier has a fixed day each month, a known material, an expected weight and an agreed price. The system creates the pickup every month and the invoice uses the agreed price.
- Need from you: "de facto" is unclear, give me the real example. Who pays whom? If the weighed weight differs, pay by the weighed value (my default) or the agreed one?
