export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export interface FirebaseEnv {
  FCM_SERVICE_ACCOUNT_JSON?: string | undefined;
  FIREBASE_PROJECT_ID?: string | undefined;
  FIREBASE_CLIENT_EMAIL?: string | undefined;
  FIREBASE_PRIVATE_KEY?: string | undefined;
}

/**
 * Reads the Firebase service account from the environment, in either form:
 * the three FIREBASE_* variables (private key with literal "\n" is accepted), or the whole key file as JSON
 * or base64 of that JSON in FCM_SERVICE_ACCOUNT_JSON. Returns undefined when nothing is set; throws when it is set but unusable.
 */
export function resolveServiceAccount(env: FirebaseEnv): ServiceAccount | undefined {
  const raw = env.FCM_SERVICE_ACCOUNT_JSON?.trim();
  if (raw) {
    const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    let parsed: Partial<ServiceAccount>;
    try {
      parsed = JSON.parse(json) as Partial<ServiceAccount>;
    } catch {
      throw new Error('FCM_SERVICE_ACCOUNT_JSON must be the service account JSON or its base64.');
    }
    return complete(parsed, 'FCM_SERVICE_ACCOUNT_JSON');
  }
  const { FIREBASE_PROJECT_ID: project_id, FIREBASE_CLIENT_EMAIL: client_email, FIREBASE_PRIVATE_KEY: key } = env;
  if (!project_id && !client_email && !key) return undefined;
  return complete({ project_id, client_email, private_key: key?.replace(/\\n/g, '\n') }, 'FIREBASE_*');
}

function complete(v: Partial<ServiceAccount>, source: string): ServiceAccount {
  if (!v.project_id || !v.client_email || !v.private_key) {
    throw new Error(`${source} must provide project_id, client_email and private_key.`);
  }
  return { project_id: v.project_id, client_email: v.client_email, private_key: v.private_key };
}
