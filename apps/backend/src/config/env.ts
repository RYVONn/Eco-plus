import { z } from 'zod';
import { resolveServiceAccount } from '../push/firebase-account.js';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  // Only while rotating the secret: the old one, so tokens signed before the change work until they expire.
  JWT_ACCESS_SECRET_PREVIOUS: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET_PREVIOUS must be at least 32 characters')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  JWT_ACCESS_TTL: z.string().default('15m'),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  CORS_ORIGINS: z.string().default(''),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(120),
  WRITE_THROTTLE_LIMIT: z.coerce.number().int().positive().default(30),
  AUTH_THROTTLE_LIMIT: z.coerce.number().int().positive().default(10),
  // Reverse proxies in front of the API (Coolify's Traefik is 1). Rate limits need it to see the real client IP.
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  // Sign-in codes one IP address may request per hour, and all phones together per day. Both cap SMS cost.
  OTP_IP_HOURLY_LIMIT: z.coerce.number().int().positive().default(30),
  OTP_DAILY_LIMIT: z.coerce.number().int().positive().default(1000),
  // Decision rule v1: a bag is worth a trip when its fill level reaches the threshold.
  READY_FILL_THRESHOLD: z.coerce.number().min(0).max(1).default(0.6),
  BUSINESS_READY_FILL_THRESHOLD: z.coerce.number().min(0).max(1).default(0.4),
  // A scan's AI fill level only drives the pickup decision when the model is at least this sure; otherwise the user's own fill level is used.
  AI_CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.8),
  // The model version the app should use. Empty until a model is trained and shipped; the app then keeps asking the user for the material.
  AI_MODEL_VERSION: z.string().trim().min(1).max(40).optional(),
  // How many kg a full bag holds. Used only to compare the AI fill level with the weighed kg in the accuracy report. Placeholder until measured.
  AI_BAG_CAPACITY_KG: z.coerce.number().positive().default(10),
  // Decision rule v2: a bag below the threshold is still collected when another open shipment is
  // within this many metres and the bag is at least MERGE_MIN_FILL full (the trip happens anyway).
  MERGE_RADIUS_M: z.coerce.number().positive().default(150),
  MERGE_MIN_FILL: z.coerce.number().min(0).max(1).default(0.3),
  // Optional. When set, stop order comes from Google Routes API; otherwise (or on failure) nearest-neighbour.
  GOOGLE_ROUTES_API_KEY: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  // Time zone that decides what "today" means for a driver.
  APP_TIMEZONE: z.string().default('Africa/Cairo'),
  // "none" sends nothing, "log" only logs how many phones would get the push. A real FCM sender is not built yet.
  PUSH_PROVIDER: z.enum(['none', 'log', 'fcm']).default('none'),
  // Firebase service account, needed when PUSH_PROVIDER is "fcm". Either the key file as JSON (or its base64)
  // in FCM_SERVICE_ACCOUNT_JSON, or the three FIREBASE_* variables below.
  FCM_SERVICE_ACCOUNT_JSON: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  FIREBASE_PROJECT_ID: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  FIREBASE_CLIENT_EMAIL: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  FIREBASE_PRIVATE_KEY: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  // Phone codes are sent by POSTing {to, text} to this URL (any SMS gateway can sit behind it).
  SMS_WEBHOOK_URL: z
    .string()
    .url()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  SMS_WEBHOOK_TOKEN: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  // Development and tests only: every phone code is this value. Refused in production.
  OTP_DEV_CODE: z
    .string()
    .regex(/^[0-9]{6}$/)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Days between delivery and the invoice due date.
  INVOICE_DUE_DAYS: z.coerce.number().int().positive().default(30),
  // Key that encrypts admin two-factor secrets in the database (at least 32 characters). Without it two-factor cannot be set up.
  TOTP_ENCRYPTION_KEY: z
    .string()
    .min(32)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Error reporting. Empty SENTRY_DSN switches it off completely.
  SENTRY_DSN: z
    .string()
    .url()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  SENTRY_ENVIRONMENT: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  SENTRY_RELEASE: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  // Admin alerts (MOA-246). The job runs every ALERT_INTERVAL_MINUTES; ALERTS_SCHEDULER=false turns the in-process timer off
  // (it is off in tests by default). A host without a long-running process calls GET /alerts/cron with CRON_SECRET instead.
  ALERTS_SCHEDULER: z.enum(['true', 'false']).optional(),
  ALERT_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  CRON_SECRET: z
    .string()
    .min(16, 'CRON_SECRET must be at least 16 characters')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // A warehouse above this share of its capacity (in stock plus reserved) raises an alert.
  ALERT_WAREHOUSE_PCT: z.coerce.number().positive().max(100).default(80),
  // A material with at most this many free kg in stock, while an order for it waits to be dispatched, raises an alert. Placeholder until the real minimum is known.
  ALERT_LOW_STOCK_KG: z.coerce.number().nonnegative().default(100),
  // A shipment collected but not weighed for longer than this many hours raises an alert.
  ALERT_UNWEIGHED_HOURS: z.coerce.number().positive().default(24),
  // A route still open after this hour (0-23, APP_TIMEZONE) on its day, or on any later day, raises an alert.
  AUTO_ASSIGN_DRIVERS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // Auto-assign only picks a driver this close to the pickup (km) whose position is at most this many hours old.
  AUTO_ASSIGN_MAX_KM: z.coerce.number().positive().default(30),
  AUTO_ASSIGN_POSITION_MAX_HOURS: z.coerce.number().positive().default(12),
  ALERT_ROUTE_END_HOUR: z.coerce.number().int().min(0).max(23).default(20),
  UPLOAD_DIR: z.string().default('./uploads'),
  // Vercel Blob read/write token. When set, bag photos go to a private Blob store instead of UPLOAD_DIR.
  BLOB_READ_WRITE_TOKEN: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(5),
  SWAGGER_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof envSchema>;

/** Validates process.env at startup and fails fast with a readable list of problems. */
export function validateEnv(raw: Record<string, unknown>): Env {
  // The Vercel Neon integration names the pooled connection string POSTGRES_URL.
  const parsed = envSchema.safeParse({ ...raw, DATABASE_URL: raw.DATABASE_URL || raw.POSTGRES_URL });
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && env.OTP_DEV_CODE) throw new Error('Invalid environment configuration:\n  - OTP_DEV_CODE: must not be set in production');
  if (env.PUSH_PROVIDER === 'fcm') {
    try {
      if (!resolveServiceAccount(env)) throw new Error('set FCM_SERVICE_ACCOUNT_JSON or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY');
    } catch (e) {
      throw new Error(`Invalid environment configuration:\n  - Firebase credentials: ${e instanceof Error ? e.message : String(e)} (required when PUSH_PROVIDER is fcm)`);
    }
  }
  return env;
}
