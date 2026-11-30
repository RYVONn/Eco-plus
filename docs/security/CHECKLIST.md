# Security checklist (MOA-265)

Reviewed on 28 Nov 2026 against `main`. **Done** = in the code and covered by a test or a command that was run. **Accepted** = a known risk, with the reason. **Open** = still to do, with the owner.

## Authentication

| Item | Status | Notes |
| --- | --- | --- |
| Password rules | Done | 8 to 72 characters, at least one letter and one number. |
| Rate limits on login, register, refresh | Done | `AUTH_THROTTLE_LIMIT` per IP (default 10 a minute). Phone codes have per-phone, per-IP and daily limits. No per-account lockout (accepted for the MVP). |
| Token expiry and revocation | Done | Access token 15 minutes, refresh token 30 days. Logout, disabling a user and deleting an account remove refresh tokens. A disabled user is refused on every request. |
| Secret rotation | Done | `JWT_ACCESS_SECRET_PREVIOUS` lets a new secret be rolled in. |
| 2FA for admin | Done, not enforced | Authenticator-app codes (TOTP, RFC 6238). `POST /auth/2fa/setup`, `/enable`, `/disable`. A code is accepted once; the secret is stored encrypted with `TOTP_ENCRYPTION_KEY`. Admins cannot sign in by phone code. **Open:** nothing forces an admin to enrol yet. Each admin must set it up and the key must be set in production. |

## Authorisation

| Item | Status | Notes |
| --- | --- | --- |
| Role checks | Done | `@Roles` on every controller; `rbac.e2e-spec.ts` covers anonymous, wrong role and disabled accounts. |
| Ownership (other people's ids) | Done | Another user's id returns 404 or has no effect for scans, pickup requests, shipments, orders, invoices (`core-flow`, `factory-orders` specs), notifications and push device tokens (`ownership.e2e-spec.ts`). |
| Admin changes | Done | User and level changes are written to `audit_logs`; an admin cannot change their own account or remove the last admin. |

## Input

| Item | Status | Notes |
| --- | --- | --- |
| Validation | Done | Every body and query goes through a zod schema. |
| SQL | Done | Prisma everywhere. The few raw queries use tagged templates (parameterised); there is no `$queryRawUnsafe`. |
| Uploads | Done, reviewed | Photo type is decided by magic bytes (JPEG, PNG), never by name or header. The stored name is 128 random bits plus the extension and the download route only accepts that exact pattern, so `../` and other paths give 404 (tested). Size limit `MAX_UPLOAD_MB`. Files are served only to signed-in users with `nosniff` and `private` cache headers. In production they live in a private Vercel Blob store. **Open:** images are not resized or re-encoded, so EXIF data (including GPS) stays in stored photos. |

## Secrets

| Item | Status | Notes |
| --- | --- | --- |
| Nothing in the repo | Done | `.env` files are ignored. `.env.test` is tracked on purpose and holds test-only values. No private key found in the git history. |
| Rotated keys | Open | Rotate `JWT_ACCESS_SECRET`, the Firebase key and the Blob token when a team member leaves. |
| Least-privilege database user | Open | Not checked on Neon. Create a role that can only read and write the app tables, and keep migrations on a separate role. |

## Transport

| Item | Status | Notes |
| --- | --- | --- |
| HTTPS and HSTS | Done | Vercel serves HTTPS only; `helmet()` sets HSTS and the other headers. |
| CORS | Done | Only the origins in `CORS_ORIGINS`. Keep it to our own domains in production. |

## Data

| Item | Status | Notes |
| --- | --- | --- |
| Minimised personal data | Done | No national ID or card data is collected. |
| Photos private | Done | See uploads. |
| Deletion on request | Done | `DELETE /me` erases personal data and stops login; refused while a pickup is open or cash is owed. Photos are deleted with it. |
| Logs without sensitive values | Done | Push logs print the title only, never message bodies, handover codes or tokens. |

## Dependencies

| Item | Status | Notes |
| --- | --- | --- |
| Backend packages | Done | `npm audit --omit=dev` reports 0 problems. Two were fixed with `overrides` in `package.json`: `zod` (pulled in by `@vercel/blob`) and `effect` (pulled in by the Prisma CLI). Remove the overrides once those packages ship fixed versions. |
| Flutter packages | Open | `flutter pub outdated` and a review were not run (no Flutter in the review environment). |
| Updates | Open | Minor updates for NestJS and others are available; apply them in a separate pull request with the full test run. |

## Abuse protection

| Item | Status | Notes |
| --- | --- | --- |
| Scan, request and login | Accepted | One global limit (`THROTTLE_LIMIT`, per IP) plus the stricter auth limits. Scan and request have no own limit. Revisit if abuse shows up. |

## Legal

| Item | Status | Notes |
| --- | --- | --- |
| Personal data law | Open | Needs the legal check in the Business track (Egypt's data protection law). Not a code task. |
