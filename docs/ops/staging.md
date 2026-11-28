# Staging on Coolify (MOA-200)

Result: every push to the `dev` branch builds the API image and deploys it to `https://api-staging.<your-domain>`, with a private PostgreSQL database, off-server backups and a one-click rollback.

Prerequisite: a server with Coolify, DNS and HTTPS from `vps-and-coolify.md`. Coolify's screens change between versions; if a label below differs, search for the closest one and tell the team so this page can be fixed.

## 1. Create the project and environment

1. Coolify, Projects, **Add**. Name it `ecoplus`.
2. Inside it use the environment named `staging` (create it if only `production` exists). Production gets its own project or server later; never point staging at the production database.

## 2. Add the database (private)

1. In the `staging` environment: **Add Resource**, Database, **PostgreSQL 16** (the CI and local compose use 16).
2. Name `ecoplus-staging-db`. Leave **Make it publicly available** **off**. The API reaches it by its internal address; nothing outside the server should ever connect to port 5432.
3. Start it. Copy the **internal** connection URL from the resource page; it goes into `DATABASE_URL` below.
4. Do not use the superuser in the app. For staging the generated user is acceptable; before production create a least-privilege user (see the `aos-database` rule).

## 3. Add the API application

1. **Add Resource**, Application, **Public or private repository** `RYVONn/Eco-plus` (a private repo needs the Coolify GitHub App or a deploy key).
2. Branch: `dev`. Build pack: **Dockerfile**. Base directory: `/apps/backend`. Dockerfile location: `/Dockerfile`.
3. Ports exposed: `3000` (or the value of `PORT`). Domain: `https://api-staging.<your-domain>`.
4. Environment variables: see `env.md`. At least `NODE_ENV=production`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `CORS_ORIGINS`, `TRUST_PROXY=1`, `TOTP_ENCRYPTION_KEY`, and `SENTRY_DSN` when the Sentry project exists. `SWAGGER_ENABLED=true` is fine on staging.
5. **Health check**: enable it, path `/health`, port `3000`, expect status `200`. `/health` also queries the database, so a deploy whose database is unreachable is not marked healthy. (The Dockerfile has its own `HEALTHCHECK` with the same path.)
6. **Persistent storage**: only if `BLOB_READ_WRITE_TOKEN` is empty. Then add a volume mounted at `/app/uploads` so photos survive a redeploy.
7. Keep **one replica**.

### Release command (migrations)

The image's start command is `npx prisma migrate deploy && node dist/main.js`: pending migrations are applied first, then the API starts. If a migration fails the container exits and Coolify keeps the previous version running. Seeding is never automatic. After the **first** deploy, seed the reference data by hand from the Coolify application terminal (or `docker exec` on the server):

```
npx tsx prisma/seed-reference.ts
```

The production image holds only production dependencies, so if `tsx` is missing run the seed from a developer machine against the staging database through an SSH tunnel instead (`ssh -L 5433:<db-internal-host>:5432 deploy@<server>` and a `DATABASE_URL` pointing at `localhost:5433`). Do not open the database port to the internet for this. Create the first admin the same way with `npm run db:create-user`.

## 4. Deploy on push

1. Application, **Webhooks** or the GitHub App option: turn on **Auto Deploy** for the branch `dev`.
2. With the GitHub App this is automatic. With a deploy key, copy the webhook URL and secret from Coolify into the repository settings, Webhooks, content type JSON, event "push".
3. Merge a pull request into `dev` and watch Coolify, Deployments. A green deploy shows the new commit; open `https://api-staging.<your-domain>/health`.
4. Deploys should only follow a green CI run: keep the branch ruleset that requires CI before merging into `dev`.

## 5. Scheduled database backups (off the server)

A backup that lives on the same disk as the database is not a backup.

1. Create a bucket at an S3-compatible provider (Backblaze B2, Cloudflare R2, Hetzner Object Storage or AWS S3) in a **different provider or at least a different location** from the server. Create an access key limited to that bucket.
2. Coolify, Storages (S3), **Add**; paste endpoint, bucket, key and secret; use **Validate connection**.
3. Database resource `ecoplus-staging-db`, **Backups**, add a schedule: daily at a quiet hour (for example `0 2 * * *`), **Save to S3** with the storage above, and a retention you can afford (starting point: 7 daily, as in the `aos-database` rule).
4. Run **Backup now** once and confirm the file appears in the bucket.
5. Once, and then every month: download one backup and restore it into a throwaway database to prove it works. The drill script and the written recovery plan come in Batch 6 (MOA-266).

## 6. Roll back

Application rollback (code):

1. Coolify, application, **Deployments**, find the last good deployment, **Redeploy** it (or **Rollback** where the button exists). Coolify keeps previous images for this.
2. Check `/health`.
3. Stop auto deploy for the branch until the fix is merged, so the bad commit does not come back on the next push.

Database rollback: migrations in this project only go forward and are never edited once merged. A code rollback therefore runs the **old code against the new schema**. Make migrations backward compatible (add columns and tables first, remove things in a later release). If a migration itself damaged data: stop the application, restore the latest backup into the database resource, redeploy the previous good commit, and write down what happened.

## 7. After a deploy: quick checklist

- [ ] `/health` answers 200 with `"db":"up"`.
- [ ] Sign in as the admin (with the two-factor code).
- [ ] Coolify shows the application healthy and CPU and RAM normal.
- [ ] Sentry shows no new errors for the release (see `monitoring.md`).
