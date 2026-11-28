import * as Sentry from '@sentry/node';

/** Starts error reporting. Without a DSN the SDK stays off and nothing is sent. Call it before the app is created. */
export function initSentry(env: Record<string, string | undefined>, overrides: Partial<Sentry.NodeOptions> = {}): void {
  const dsn = env.SENTRY_DSN || undefined;
  if (!dsn && !overrides.dsn) return;
  Sentry.init({
    dsn,
    environment: env.SENTRY_ENVIRONMENT || env.NODE_ENV || 'development',
    release: env.SENTRY_RELEASE || undefined,
    // Errors only: no performance traces, and no personal data (cookies, IP addresses, request bodies).
    tracesSampleRate: 0,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    beforeSend: scrubEvent,
    ...overrides,
  });
}

/** Removes anything that could carry a token, a password or a phone number before an event leaves the server. */
export function scrubEvent<T extends Sentry.ErrorEvent>(event: T): T {
  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    delete event.request.query_string;
    if (event.request.headers) {
      for (const name of Object.keys(event.request.headers)) {
        if (/^(authorization|cookie|set-cookie|x-api-key)$/i.test(name)) delete event.request.headers[name];
      }
    }
  }
  delete event.user;
  return event;
}

/** Reports an error that the API did not expect (a bug), tagged with the request id from the logs. Never throws. */
export function reportUnexpectedError(
  error: unknown,
  ctx: { requestId?: string; method?: string; route?: string },
): void {
  if (!Sentry.isEnabled()) return;
  try {
    Sentry.withScope((scope) => {
      if (ctx.requestId) scope.setTag('request_id', ctx.requestId);
      if (ctx.method) scope.setTag('http.method', ctx.method);
      if (ctx.route) scope.setTag('http.route', ctx.route);
      Sentry.captureException(error);
    });
  } catch {
    // Error reporting must never break the response.
  }
}
