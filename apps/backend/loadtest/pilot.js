// Load test for the pilot flow: register, sign in, upload a photo, scan, request pickup, read lists.
// Run against a STAGING copy of the API, never production: it creates users and requests.
//
//   k6 run -e API=https://<staging-api> -e VUS=20 loadtest/pilot.js        (expected pilot load)
//   k6 run -e API=https://<staging-api> -e VUS=200 loadtest/pilot.js       (10 times that)
//
// The per-IP limits would block one load machine. On the staging API set
// THROTTLE_LIMIT=100000, AUTH_THROTTLE_LIMIT=100000, WRITE_THROTTLE_LIMIT=100000 before the run.
import encoding from 'k6/encoding';
import http from 'k6/http';
import { check, group, sleep } from 'k6';

const API = __ENV.API;
const VUS = Number(__ENV.VUS || 20);

export const options = {
  stages: [
    { duration: '30s', target: VUS },
    { duration: '2m', target: VUS },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800'],
  },
};

// 1x1 JPEG, enough for the upload path.
const JPEG = encoding.b64decode(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'std',
);

const json = { 'Content-Type': 'application/json' };

export default function () {
  const id = `${__VU}-${__ITER}-${Date.now()}`;
  const phone = `+2010${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
  let token;

  group('register', () => {
    const r = http.post(`${API}/auth/register`, JSON.stringify({ name: 'Load Test', phone, password: 'Test1234!', role: 'citizen' }), { headers: json });
    check(r, { 'registered': (x) => x.status === 201 });
    token = r.json('accessToken');
  });
  if (!token) return;
  const auth = { headers: { ...json, Authorization: `Bearer ${token}` } };

  let imageUrl;
  group('upload photo', () => {
    const r = http.post(`${API}/uploads/image`, { file: http.file(JPEG, `${id}.jpg`, 'image/jpeg') }, { headers: { Authorization: `Bearer ${token}` } });
    check(r, { 'uploaded': (x) => x.status === 201 || x.status === 200 });
    imageUrl = r.json('url');
  });

  let scanId;
  group('scan', () => {
    const r = http.post(`${API}/scans`, JSON.stringify({ imageUrl, contentType: 'plastic', fillLevel: 0.6, lat: 30.04 + Math.random() / 100, lng: 31.23 + Math.random() / 100 }), auth);
    check(r, { 'scan saved': (x) => x.status === 201 });
    scanId = r.json('id');
  });

  group('request pickup', () => {
    const r = http.post(`${API}/pickup-requests`, JSON.stringify({ scanId }), auth);
    check(r, { 'request saved': (x) => x.status === 201 });
  });

  group('lists', () => {
    for (const path of ['/me', '/notifications?limit=20', '/pickup-requests', '/shipments']) {
      const r = http.get(`${API}${path}`, auth);
      check(r, { [`GET ${path}`]: (x) => x.status === 200 });
    }
  });
  sleep(1);
}
