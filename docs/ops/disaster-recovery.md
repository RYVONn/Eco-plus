# Disaster recovery (MOA-266)

One page. Print it. Last reviewed: when this file was merged; review it after every infrastructure change.

## What can go wrong and what we do

| Situation | First action | Section |
|---|---|---|
| Bad deploy, app broken | Redeploy the last good version | 2 |
| Bad migration damaged data | Stop the app, restore the latest backup | 3 |
| Database gone or corrupted | Restore the latest backup into a new database | 3 |
| Whole server or account lost | Rebuild from the repository, restore the backup | 4 |
| Secret leaked | Rotate it first (see `aos-security`), then redeploy | 5 |

## 1. Who and where

| Item | Value |
|---|---|
| Decides and runs recovery | Project owner (fill in name and phone) |
| Backup | A second person who has the access below (fill in) |
| Code | GitHub `RYVONn/Eco-plus`, branch `main` (production), `dev` (staging) |
| Production | Vercel (API) and Neon (PostgreSQL). Check the Neon project for its own point-in-time restore window |
| Staging | Coolify server, database `ecoplus-staging-db`, backups to the S3 bucket set up in `staging.md` section 5 |
| Secrets | Vercel and Coolify environment variables; list in `env.md`. No secret lives in the repository |

Fill the blanks before the pilot. Tell the team where the passwords are kept (the team password manager), never in this file.

## 2. Redeploy the last good version

- Vercel: project, Deployments, pick the last green deployment, Promote to Production (or Instant Rollback).
- Coolify (staging): application, Deployments, Redeploy the last good one. See `staging.md` section 6.
- Then check `/health` returns `"db":"up"`.
- Migrations only go forward. The old code then runs on the new schema, so rollback is safe only if the migration was backward compatible.

## 3. Restore the database

1. Stop writes: stop the application (Coolify) or pause the Vercel project.
2. Pick the newest backup before the damage: Coolify S3 bucket for staging; Neon restore point or branch for production.
3. Prove it first. Run the drill on the backup file: `scripts/backup-restore-drill.sh path/to/backup.dump`. It restores into a throwaway database, runs checks (migrations finished, admin exists, ledger trigger present, points totals equal the ledger) and prints how long it took. Do not restore over the live database until it prints `DRILL PASSED`.
4. Restore into a new database, point `DATABASE_URL` and `DATABASE_URL_UNPOOLED` at it, redeploy the last good commit, check `/health`.
5. Compare the points totals: the drill's last check does it. Write down what was lost.

## 4. Rebuild from nothing

1. Create the database (PostgreSQL 16) and restore the latest backup, or for an empty start run `prisma migrate deploy` then the reference seed (`prisma/seed-reference.ts`) and create the first admin with `npm run db:create-user`.
2. Create the hosting project, set the environment variables from `env.md`, connect the repository, deploy `main`.
3. Point DNS at the new host, wait for HTTPS, check `/health`.
4. Sign in as admin, run the smoke checklist in `staging.md` section 7.

## 5. Data loss window

| Environment | Backup interval | Worst-case data loss | Verified |
|---|---|---|---|
| Staging | Daily at 02:00 (Coolify to S3) | Up to 24 hours | Run the drill monthly and write the result below |
| Production | Neon's point-in-time restore (window depends on the plan; confirm and write it here) | Minutes if the plan allows, otherwise the plan's window | Not yet verified |

Weighing is the source of truth: if the last hours are lost, re-enter weighed records from the paper or slip photos, then let the ledger recompute.

If a secret leaked: rotate it in the provider, update Vercel and Coolify, redeploy, and revoke refresh tokens (`refresh_tokens` table) so every user signs in again.

## 6. Drill log

| Date | Who | Backup used | Restore time | Result | Notes |
|---|---|---|---|---|---|
| | | | | | |

Targets: restore under 30 minutes, drill every month, and always after changing the backup setup. The script was tested on a migrated sample database only; the first real staging backup still has to be drilled.
