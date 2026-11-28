# Environment variables (MOA-200)

Names and meaning only. **Never put a value in this file, in Git, in a chat or in a ticket.** Values live in Coolify (Application, Environment Variables) and in each developer's own `apps/backend/.env` (ignored by Git). The source of truth for defaults and validation is `apps/backend/src/config/env.ts`; the API refuses to start with a readable list of problems if something required is missing or wrong.

"Secret" means: generate it randomly, store it in the password manager, mark it as a secret in Coolify, and rotate it if it ever appears anywhere it should not.

## Required on staging and production

| Name | Secret | Meaning |
|---|---|---|
| `NODE_ENV` | no | `production` on both staging and production. |
| `DATABASE_URL` | yes | PostgreSQL connection string. In Coolify use the **internal** address of the database resource. `POSTGRES_URL` is read as a fallback (the Vercel Neon integration names it that). |
| `JWT_ACCESS_SECRET` | yes | Signs access tokens. At least 32 random characters. Different on every environment. |
| `CORS_ORIGINS` | no | Comma separated list of web origins allowed to call the API (the staging web app and dashboard). |
| `TRUST_PROXY` | no | Number of reverse proxies in front of the API. `1` behind Coolify. Rate limits need it to see real client addresses. |

## Recommended on staging and production

| Name | Secret | Meaning |
|---|---|---|
| `PORT` | no | Listening port. Default 3000. Must match the port set on the Coolify application. |
| `TOTP_ENCRYPTION_KEY` | yes | Encrypts admin two-factor secrets. At least 32 random characters. Without it admins cannot enrol. Do not change it after admins enrol, or their codes stop working. |
| `SENTRY_DSN` | yes | Error reporting target. Empty means reporting is off. See `monitoring.md`. |
| `SENTRY_ENVIRONMENT` | no | Label shown in Sentry, for example `staging`. Defaults to `NODE_ENV`. |
| `SENTRY_RELEASE` | no | Version label shown in Sentry. Set it to the deployed commit. Coolify exposes the commit as `SOURCE_COMMIT`; check the build log to confirm it is there before relying on it. |
| `SWAGGER_ENABLED` | no | `true` shows the API docs page at `/docs`. Keep `false` outside staging. |

## Optional features

| Name | Secret | Meaning |
|---|---|---|
| `PUSH_PROVIDER` | no | `none`, `log` or `fcm`. `fcm` needs the Firebase variables below. |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` | no | Firebase service account identity, needed when `PUSH_PROVIDER=fcm`. |
| `FIREBASE_PRIVATE_KEY` | yes | Firebase service account key (newlines written as `\n`). |
| `FCM_SERVICE_ACCOUNT_JSON` | yes | Alternative to the three variables above: the key file as JSON or base64. |
| `BLOB_READ_WRITE_TOKEN` | yes | Private Vercel Blob store for photos. Empty means photos go to local disk (`UPLOAD_DIR`), which needs a persistent volume in Coolify. |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB` | no | Local photo folder and the size limit in MB. |
| `SMS_WEBHOOK_URL`, `SMS_WEBHOOK_TOKEN` | token yes | SMS gateway used to send phone sign-in codes. |
| `OTP_IP_HOURLY_LIMIT`, `OTP_DAILY_LIMIT` | no | Caps on sign-in codes per address per hour and in total per day. They limit SMS cost. |
| `CRON_SECRET` | yes | Optional, at least 16 characters. Lets a scheduler (Vercel Cron) call `GET /alerts/cron` with `Authorization: Bearer <value>`. Unset means that URL answers 404. |
| `GOOGLE_ROUTES_API_KEY` | yes | Optional, orders route stops with Google. Empty means nearest-neighbour. |

## Tuning (defaults are fine to start)

`JWT_ACCESS_SECRET_PREVIOUS` (only while rotating the secret), `JWT_ACCESS_TTL`, `REFRESH_TTL_DAYS`, `THROTTLE_LIMIT`, `AUTH_THROTTLE_LIMIT`, `READY_FILL_THRESHOLD`, `BUSINESS_READY_FILL_THRESHOLD`, `MERGE_RADIUS_M`, `MERGE_MIN_FILL`, `APP_TIMEZONE`, `INVOICE_DUE_DAYS`, `AI_CONFIDENCE_THRESHOLD`, `AI_BAG_CAPACITY_KG`, `ALERTS_SCHEDULER`, `ALERT_INTERVAL_MINUTES`, `ALERT_WAREHOUSE_PCT`, `ALERT_LOW_STOCK_KG`, `ALERT_UNWEIGHED_HOURS`, `ALERT_ROUTE_END_HOUR`.

## Never set outside development

`OTP_DEV_CODE`: makes every phone code the same value. The API refuses to start with it when `NODE_ENV=production`.

## Where to set them

1. Coolify, the API application, Environment Variables. Mark secrets as secret.
2. After a change, redeploy; the API reads variables only at start.
3. The Postgres user and password of the Coolify database resource are created by Coolify; copy the internal connection string from the resource page into `DATABASE_URL`.
