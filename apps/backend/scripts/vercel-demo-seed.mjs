// One-time demo data on the production database, run right after the migrations of a production build.
// It skips itself once the demo citizen exists, and it never fails the deploy. Remove it from vercel-build when the demo is over.
import { spawnSync } from 'node:child_process';
import pg from 'pg';

if (process.env.VERCEL_ENV !== 'production') process.exit(0);

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
const env = { ...process.env, DATABASE_URL: url, DEMO_CONFIRM: 'yes', DEMO_PASSWORD: process.env.DEMO_PASSWORD || 'EcoDemo2026' };

try {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const demo = await client.query(`select 1 from users where email = 'demo.citizen@demo.ecoplus.test'`);
  const levels = await client.query('select count(*)::int as n from levels');
  await client.end();
  if (demo.rowCount > 0) {
    console.log('Demo data already there, skipping.');
    process.exit(0);
  }
  if (levels.rows[0].n === 0) spawnSync('npx', ['tsx', 'prisma/seed-reference.ts'], { stdio: 'inherit', env });
  const r = spawnSync('npx', ['tsx', 'prisma/seed-demo.ts'], { stdio: 'inherit', env });
  console.log(r.status === 0 ? 'Demo data added.' : `Demo seed failed (exit ${r.status}); the deploy continues.`);
} catch (e) {
  console.log('Demo seed skipped:', e instanceof Error ? e.message : e);
}
process.exit(0);
