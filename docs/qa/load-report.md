# Load test report (MOA-267)

Status: **numbers not measured yet.** The script is ready; k6 was not available where it was written and staging does not exist yet, so nothing below is a result. Do not quote this page as proof of capacity until the table is filled from a real run.

## How to run

1. Install k6 (https://k6.io/docs/get-started/installation/).
2. On staging only, raise `THROTTLE_LIMIT` and `AUTH_THROTTLE_LIMIT` for the run (all virtual users share one IP) and put them back after.
3. Make sure the seeded accounts exist and the admin has two-factor off, or add `-e SKIP_ADMIN=1`.
4. Run, smoke first:

```
k6 run -e BASE_URL=https://api-staging.<domain> -e PASSWORD=<seed password> -e PROFILE=smoke scripts/load/k6-load.js
k6 run -e BASE_URL=... -e PASSWORD=... -e PROFILE=pilot scripts/load/k6-load.js
k6 run -e BASE_URL=... -e PASSWORD=... -e PROFILE=x10   scripts/load/k6-load.js
```

Never run it against production. Watch CPU, RAM and database connections in Coolify during the run.

## Profiles

| Profile | Citizens | Drivers | Admins | Hold time | Meaning |
|---|---|---|---|---|---|
| smoke | 1 | 1 | 1 | 1 min | Script works |
| pilot | 40 | 5 | 3 | 5 min | Placeholder for peak hour of a pilot with about 200 active citizens |
| x10 | 400 | 50 | 30 | 5 min | Ten times the pilot, to find the first bottleneck |

The pilot size is an assumption until the real pilot is agreed. Change it in the script.

## Targets (pass/fail thresholds in the script)

- Errors under 1 percent.
- 95th percentile under 800 ms overall; scan and pickup under 1000 ms; driver routes under 600 ms; admin stats under 1500 ms; 99th percentile under 2000 ms.

## Results (fill in)

| Profile | Date | Build | Requests/s | p95 ms | p99 ms | Error % | CPU peak | DB connections peak | Pass |
|---|---|---|---|---|---|---|---|---|---|
| smoke | | | | | | | | | |
| pilot | | | | | | | | | |
| x10 | | | | | | | | | |

## Bottlenecks and actions (fill in)

| Finding | Evidence | Action | Issue |
|---|---|---|---|
| | | | |
