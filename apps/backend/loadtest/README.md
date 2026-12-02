# Load test (MOA-267)

`pilot.js` simulates citizens: register, upload a photo, scan, request a pickup, read their lists.

1. Use a **staging** API with its own database. Never production.
2. On staging set `THROTTLE_LIMIT`, `AUTH_THROTTLE_LIMIT` and `WRITE_THROTTLE_LIMIT` to 100000 for the run, otherwise one machine gets blocked by the per-IP limits.
3. Install k6 (https://k6.io/docs/get-started/installation/) and run:
   - expected pilot load: `k6 run -e API=https://<staging-api> -e VUS=20 loadtest/pilot.js`
   - 10 times that: `k6 run -e API=https://<staging-api> -e VUS=200 loadtest/pilot.js`
4. Write down, for both runs: requests per second, p95 response time, error rate (k6 prints them), and what the first bottleneck was (Neon connections, function time, Blob).
5. Put the numbers and the decision (when a bigger plan is needed) in `docs/ops/load-test.md` and update the feasibility model.

The thresholds in the script (errors under 1%, p95 under 800 ms) are placeholders until the team agrees real targets.
