// Load test for the EcoPlus API. Run against STAGING only, never production.
//
//   k6 run -e BASE_URL=https://api-staging.example.com -e PROFILE=pilot scripts/load/k6-load.js
//   PROFILE: smoke (1 user, 1 min) | pilot (expected pilot load) | x10 (ten times the pilot)
//
// Needs seeded test accounts (citizen@, driver@, admin@ ecoplus.test) and their shared password:
//   -e PASSWORD=...   -e ADMIN_PASSWORD=...  (ADMIN_PASSWORD defaults to PASSWORD)
// The admin must have two-factor off on staging, or the admin scenario is skipped (set SKIP_ADMIN=1).
// Raise THROTTLE_LIMIT and AUTH_THROTTLE_LIMIT on staging for the run: all virtual users share one IP,
// so the default rate limit would answer 429 and the numbers would measure the limiter, not the API.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE = (__ENV.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const PASSWORD = __ENV.PASSWORD || '';
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || PASSWORD;
const SKIP_ADMIN = __ENV.SKIP_ADMIN === '1';
const PROFILE = __ENV.PROFILE || 'smoke';

// Pilot assumption (placeholder until the pilot size is agreed): 200 active citizens, 5 drivers, 3 admins,
// peak hour with about 40 citizens online at once. Change the numbers here, not the scenarios.
const PROFILES = {
  smoke: { citizens: 1, drivers: 1, admins: 1, duration: '1m' },
  pilot: { citizens: 40, drivers: 5, admins: 3, duration: '5m' },
  x10: { citizens: 400, drivers: 50, admins: 30, duration: '5m' },
};
const p = PROFILES[PROFILE];
if (!p) throw new Error(`Unknown PROFILE ${PROFILE}`);

const scenario = (exec, vus) => ({
  executor: 'ramping-vus',
  exec,
  startVUs: 0,
  stages: [
    { duration: '30s', target: vus },
    { duration: p.duration, target: vus },
    { duration: '20s', target: 0 },
  ],
  gracefulRampDown: '10s',
});

export const options = {
  scenarios: {
    citizens: scenario('citizen', p.citizens),
    drivers: scenario('driver', p.drivers),
    ...(SKIP_ADMIN ? {} : { admins: scenario('admin', p.admins) }),
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800', 'p(99)<2000'],
    'http_req_duration{name:scan}': ['p(95)<1000'],
    'http_req_duration{name:pickup}': ['p(95)<1000'],
    'http_req_duration{name:driver_routes}': ['p(95)<600'],
    'http_req_duration{name:admin_stats}': ['p(95)<1500'],
    unexpected_status: ['count<5'],
  },
};

const unexpected = new Counter('unexpected_status');
const json = { headers: { 'Content-Type': 'application/json' } };

function login(identifier, password) {
  const res = http.post(`${BASE}/auth/login`, JSON.stringify({ identifier, password }), {
    ...json,
    tags: { name: 'login' },
  });
  if (!check(res, { 'login 200/201': (r) => r.status === 200 || r.status === 201 })) {
    unexpected.add(1);
    return null;
  }
  return res.json('accessToken');
}

const authed = (token, name) => ({
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  tags: { name },
});

export function setup() {
  if (!PASSWORD) throw new Error('Pass -e PASSWORD=<seed password>');
  const res = http.get(`${BASE}/health`);
  if (res.status !== 200) throw new Error(`/health answered ${res.status}`);
}

export function citizen() {
  const token = login('citizen@ecoplus.test', PASSWORD);
  if (!token) return sleep(5);
  const scan = http.post(
    `${BASE}/scans`,
    JSON.stringify({ contentType: 'plastic', fillLevel: 0.7, source: 'manual' }),
    authed(token, 'scan'),
  );
  check(scan, { 'scan created': (r) => r.status === 201 }) || unexpected.add(1);
  sleep(1);
  if (scan.status === 201) {
    const pickup = http.post(`${BASE}/pickup-requests`, JSON.stringify({ scanId: scan.json('id') }), authed(token, 'pickup'));
    // 409 is fine: the seeded citizen may already have an open request for this scan window.
    check(pickup, { 'pickup accepted': (r) => [201, 409].includes(r.status) }) || unexpected.add(1);
  }
  http.get(`${BASE}/me`, authed(token, 'me'));
  sleep(3 + Math.random() * 4);
}

export function driver() {
  const token = login('driver@ecoplus.test', PASSWORD);
  if (!token) return sleep(5);
  const res = http.get(`${BASE}/driver/routes`, authed(token, 'driver_routes'));
  check(res, { 'routes 200': (r) => r.status === 200 }) || unexpected.add(1);
  sleep(5 + Math.random() * 5);
}

export function admin() {
  const token = login('admin@ecoplus.test', ADMIN_PASSWORD);
  if (!token) return sleep(5);
  const res = http.get(`${BASE}/admin/stats`, authed(token, 'admin_stats'));
  check(res, { 'stats 200': (r) => r.status === 200 }) || unexpected.add(1);
  sleep(10 + Math.random() * 10);
}
