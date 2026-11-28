import * as Sentry from '@sentry/node';
import type { ErrorEvent } from '@sentry/node';
import { initSentry, reportUnexpectedError, scrubEvent } from './sentry.js';
import { formatRequestLog } from './request-id.middleware.js';

describe('error reporting', () => {
  afterEach(async () => {
    await Sentry.close();
  });

  it('stays off and never throws when no DSN is set', () => {
    initSentry({});
    expect(Sentry.isEnabled()).toBe(false);
    expect(() => reportUnexpectedError(new Error('boom'), { requestId: 'abc-12345678' })).not.toThrow();
  });

  it('captures an unexpected error with the request id as a tag, without personal data', async () => {
    const sent: ErrorEvent[] = [];
    initSentry(
      { SENTRY_DSN: 'https://public@sentry.example.test/1', SENTRY_ENVIRONMENT: 'staging', SENTRY_RELEASE: 'abc123' },
      {
        beforeSend: (e) => {
          sent.push(scrubEvent(e));
          return null;
        },
      },
    );
    expect(Sentry.isEnabled()).toBe(true);
    reportUnexpectedError(new Error('forced'), { requestId: 'req-12345678', method: 'POST', route: '/admin/ops/test-error' });
    await Sentry.flush(2000);
    expect(sent).toHaveLength(1);
    expect(sent[0].tags).toMatchObject({ request_id: 'req-12345678', 'http.method': 'POST' });
    expect(sent[0].environment).toBe('staging');
    expect(sent[0].release).toBe('abc123');
  });

  it('scrubs tokens, cookies, bodies and users from an event', () => {
    const event = {
      request: {
        data: { password: 'secret' },
        cookies: { a: 'b' },
        query_string: 'phone=+2010',
        headers: { Authorization: 'Bearer x', 'X-Request-Id': 'keep', Cookie: 'a=b' },
      },
      user: { id: 1, ip_address: '1.2.3.4' },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event);
    expect(out.request).toEqual({ headers: { 'X-Request-Id': 'keep' } });
    expect(out.user).toBeUndefined();
  });
});

describe('formatRequestLog', () => {
  const line = { requestId: 'req-12345678', method: 'GET', path: '/health', status: 200, durationMs: 4 };

  it('writes one JSON object with the request id in production', () => {
    const out = JSON.parse(formatRequestLog(line, true, new Date('2026-11-28T12:00:00Z')));
    expect(out).toEqual({ time: '2026-11-28T12:00:00.000Z', level: 'info', context: 'HTTP', ...line });
  });

  it('writes a readable line otherwise', () => {
    expect(formatRequestLog(line, false)).toBe('req-12345678 GET /health 200 4ms');
  });
});
