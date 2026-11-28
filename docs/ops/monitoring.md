# Monitoring and alerts (MOA-238)

Four layers, from cheapest to richest: an uptime check on `/health`, Coolify server alerts (CPU, RAM, disk), request logs with a request id, and Sentry for unexpected errors. This page says how each is set up, who is told, and what to do first.

## 1. Uptime check on /health

`GET /health` needs no token, answers `200` with `{"status":"ok","db":"up"}`, and answers `503` with code `db_unavailable` when PostgreSQL cannot be reached. So one check covers both the API and its database.

1. Create a free account at an uptime monitor (UptimeRobot or Better Stack both have a free tier; **to verify** the current limits and the shortest check interval on their pricing pages).
2. Add an **HTTP(s)** monitor for `https://api-staging.<your-domain>/health`, interval as short as the free plan allows (5 minutes is typical), alert after **2** failed checks in a row to avoid noise.
3. Optional keyword check for `"db":"up"`, so a `200` with a broken database body is still caught.
4. Send alerts to the on-call email and to the team chat channel. Add the monitor's status page to the staging notes.
5. Repeat for production when it exists.

## 2. Server alerts in Coolify (CPU, RAM, disk)

1. Coolify, **Notifications**: connect at least one channel (email, Telegram or Discord).
2. Turn on the events for: deployment failed, backup failed, server unreachable, and **high disk usage** and **high CPU or RAM** where Coolify offers thresholds for your version (labels differ between versions; **to verify**). Disk is the one that bites first: images, logs and database grow.
3. Suggested thresholds to start: disk at 80%, RAM at 90% for 10 minutes, CPU at 90% for 10 minutes. These are first guesses; adjust after a week of real numbers.
4. Docker's default log driver never rotates logs and can fill the disk. On the server, in `/etc/docker/daemon.json`:

   ```
   { "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "5" } }
   ```

   then `sudo systemctl restart docker` (this restarts containers; do it once, in a quiet moment, before real users). New containers get at most about 50 MB of log each. Existing containers keep their old setting until they are recreated by a redeploy.

## 3. Request logs with a request id

- Every request gets an id. It is returned to the caller in the `x-request-id` header and in the `requestId` field of every error body, and an incoming `x-request-id` (8 to 64 letters, digits, `_` or `-`) is kept.
- In production (`NODE_ENV=production`) the API writes **one JSON line per request**: `{"time","level","context":"HTTP","requestId","method","path","status","durationMs"}`. Query strings, bodies, headers and tokens are never logged. Locally the same information is a plain text line.
- Unexpected errors are logged by the exception filter in plain text, starting with the same request id and including the stack trace.
- Find a request: Coolify, application, **Logs**, search for the id. A user who reports a problem can read the id from the error screen or from the response header.

**Retention.** Logs live in the container's Docker log files, limited by the rotation above to about 50 MB per container, which is roughly a few days at pilot traffic (**to verify** after the first week by checking how far back `docker logs` goes). That is deliberately short: logs hold addresses and ids, so they are not kept longer than needed. Anything that must outlive it (an incident) is copied into the post-mortem. Sentry events follow the retention of the Sentry plan (**to verify** on the plan page; the free plan keeps events for a limited number of days).

## 4. Sentry (unexpected errors)

What is sent: only **unexpected** errors (bugs that end in a 500). Normal client errors (400, 401, 403, 404, 409, 422, 429) and a `503` from `/health` are not sent. Each event carries the tag `request_id`, the HTTP method and route, the environment and the release. Cookies, authorization headers, request bodies, query strings, users and IP addresses are not collected, and a second filter in code removes them again before sending.

### Set up

1. Create a Sentry account (EcoPlus workspace) and a project, platform **Node.js**.
2. Copy the project DSN (Settings, Client Keys). Treat it as a secret.
3. In Coolify, API application, add `SENTRY_DSN`, `SENTRY_ENVIRONMENT=staging` and `SENTRY_RELEASE` (the commit), then redeploy. Empty `SENTRY_DSN` turns reporting off, so local development sends nothing.
4. In Sentry, Alerts: create a rule "a new issue is created" and another "an issue is seen more than 10 times in 1 hour" that email the on-call person and post to the team channel.

### Prove it works (force one error)

An admin-only endpoint raises one error on purpose. It answers 500 every time and does nothing else.

1. Sign in as an admin (with the two-factor code) and copy the access token.
2. Run:

   ```
   curl -i -X POST https://api-staging.<your-domain>/admin/ops/test-error -H "Authorization: Bearer <token>"
   ```

3. Expect `HTTP 500`, a body with `"code":"internal_error"` and a `requestId`, and the same id in the `x-request-id` header.
4. In Sentry, within about a minute, an issue "Sentry test error: raised on purpose by an admin" appears with the tag `request_id` equal to that id. Search the logs for the same id to see the request line next to it.
5. Resolve the issue in Sentry. Do this once after setup and after any change to the Sentry settings.

## Who is told and what to do first

| Signal | Who is told | First thing to do |
|---|---|---|
| Uptime check fails (API or database down) | On-call person by email and chat | Open `https://api-staging.<your-domain>/health`. `503 db_unavailable`: check the database resource in Coolify (running? disk full?), restart it, then the API. No answer at all: check the server in the provider console, then Coolify. Last deploy just before? Roll back (see `staging.md`). |
| Disk above 80% | On-call person | `docker system df`, then `docker image prune -a` and `docker builder prune` for old build layers. Check log rotation (section 2) and the size of the database and uploads. Grow the disk if it keeps filling. |
| RAM or CPU high | On-call person | Coolify, Servers, Metrics. Is it a build? Wait. Is it the API? Look for a loop in the logs, restart, then raise the server size. |
| Deployment or backup failed | On-call person | Open the deployment or backup log in Coolify. A failed backup is urgent: fix it the same day. |
| New or repeating Sentry issue | On-call person and the backend owner | Open the issue, copy the `request_id` tag, search the logs for it, reproduce with the route shown. Add a test with the fix. |

Who is on call: one named person per week, written in the team table (`MOA-272`). Until that exists, the project owner receives everything.

## Check list after setup

- [ ] Uptime monitor is green and a test alert reached the on-call email.
- [ ] Coolify notification channel works (send its test message).
- [ ] Docker log rotation is configured.
- [ ] The forced error appeared in Sentry with the right `request_id`.
- [ ] Sentry alert rules exist and notify a person.
