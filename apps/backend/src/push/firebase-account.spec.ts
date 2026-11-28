import { generateKeyPairSync } from 'node:crypto';
import { validateEnv } from '../config/env.js';
import { resolveServiceAccount } from './firebase-account.js';

const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const account = { project_id: 'eco-test', client_email: 'sa@eco-test.iam.gserviceaccount.com', private_key: key };

describe('resolveServiceAccount', () => {
  it('returns undefined when nothing is set', () => {
    expect(resolveServiceAccount({})).toBeUndefined();
  });

  it('reads the key file as JSON', () => {
    expect(resolveServiceAccount({ FCM_SERVICE_ACCOUNT_JSON: JSON.stringify(account) })).toEqual(account);
  });

  it('reads the key file as base64', () => {
    const b64 = Buffer.from(JSON.stringify(account)).toString('base64');
    expect(resolveServiceAccount({ FCM_SERVICE_ACCOUNT_JSON: b64 })).toEqual(account);
  });

  it('reads the three variables and turns literal \\n into new lines', () => {
    const escaped = key.replace(/\n/g, '\\n');
    expect(
      resolveServiceAccount({ FIREBASE_PROJECT_ID: account.project_id, FIREBASE_CLIENT_EMAIL: account.client_email, FIREBASE_PRIVATE_KEY: escaped }),
    ).toEqual(account);
  });

  it('throws when a part is missing or the value is not usable', () => {
    expect(() => resolveServiceAccount({ FIREBASE_PROJECT_ID: 'x' })).toThrow('project_id, client_email and private_key');
    expect(() => resolveServiceAccount({ FCM_SERVICE_ACCOUNT_JSON: 'not json' })).toThrow('JSON or its base64');
  });
});

describe('validateEnv with PUSH_PROVIDER=fcm', () => {
  const base = { DATABASE_URL: 'postgresql://u@localhost:5432/db', JWT_ACCESS_SECRET: 'x'.repeat(32), PUSH_PROVIDER: 'fcm' };

  it('fails at start-up without credentials', () => {
    expect(() => validateEnv(base)).toThrow('Firebase credentials');
  });

  it('starts with the three variables', () => {
    const env = validateEnv({ ...base, FIREBASE_PROJECT_ID: account.project_id, FIREBASE_CLIENT_EMAIL: account.client_email, FIREBASE_PRIVATE_KEY: key });
    expect(env.PUSH_PROVIDER).toBe('fcm');
  });
});
