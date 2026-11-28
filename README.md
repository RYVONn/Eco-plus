# EcoPlus

[![Backend CI](https://github.com/RYVONn/Eco-plus/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/RYVONn/Eco-plus/actions/workflows/ci.yml)
[![Flutter CI](https://github.com/RYVONn/Eco-plus/actions/workflows/flutter.yml/badge.svg?branch=main)](https://github.com/RYVONn/Eco-plus/actions/workflows/flutter.yml)

Recycling collection platform: households and businesses scan a bag, a driver collects it, the warehouse weighs it,
the customer earns points, and factories order the sorted material.

Graduation project that is meant to become a real business. The full study (use cases, ERD, feasibility, competitors,
phases) is in [docs/product/ecoplus_project.html](docs/product/ecoplus_project.html).

## Repository layout

```
apps/
  backend/     NestJS + Prisma + PostgreSQL REST API (Phases 0 to 3 built)
  frontend/    Flutter mobile app, one app for every role: citizen, business, driver, employee, buyer, admin
  dashboard/   Flutter app for the admin, warehouse employee and factory (users, levels, routes, orders, invoices, stock)
docs/          Status, roadmap, product, architecture, design, security, deployment, reports
infra/         Hosting configs (empty for now)
packages/      Shared Flutter packages (eco_core, eco_ui)
scripts/       gen-docs.py regenerates the API, schema and ERD docs
.github/       CI workflows, pull request template, branch ruleset
```

## Status (28 Nov 2026)

| Part | State |
| --- | --- |
| Backend | 27 tables, 86 endpoints, 207 automated tests (101 unit, 106 end to end). CI runs them on every pull request and is green on `main`. |
| Mobile app | Built for every role, 41 widget tests in CI. Not tested on real phones or stores yet. |
| Dashboard | Built, 4 widget tests in CI. |
| Hosting | Backend on Vercel with Neon. Photos go to private Vercel Blob once `BLOB_READ_WRITE_TOKEN` is set. Details in [docs/deployment/VERCEL.md](docs/deployment/VERCEL.md). |
| Push notifications | Code is done (tap opens the shipment). Needs a Firebase project and a phone to verify. |
| Docker | Compose file reviewed, never run end to end. |

What is missing and what only the owner can do: [docs/STATUS.md](docs/STATUS.md).

## Getting started

Backend (needs Node and PostgreSQL):

```bash
cd apps/backend
cp .env.example .env     # then edit DATABASE_URL and JWT_ACCESS_SECRET
npm install
npx prisma migrate dev
npm run db:seed
npm run start:dev        # http://localhost:3000
```

Or with Docker: see [apps/backend/README.md](apps/backend/README.md). Flutter apps: `cd apps/frontend` (or `apps/dashboard`), `flutter pub get`, `flutter run`.

Full steps, test accounts and the API flow are in [apps/backend/README.md](apps/backend/README.md).

## Working on it

See [docs/WORKFLOW.md](docs/WORKFLOW.md). Short version: one branch per task named `type/moa-<issue>-short-name` (`feat`, `fix`, `docs`, `chore`), pull request into `main`, CI must pass, delete the branch after the merge.
Tasks live in Linear (project EcoPlus, issues MOA-196 and up).
