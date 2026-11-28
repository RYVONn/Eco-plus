import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const logger = new Logger('HTTP');

export interface RequestLine {
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
}

/** One JSON object per request in production (easy to search and filter), a readable line otherwise. */
export function formatRequestLog(line: RequestLine, json: boolean, now = new Date()): string {
  if (!json) return `${line.requestId} ${line.method} ${line.path} ${line.status} ${line.durationMs}ms`;
  return JSON.stringify({ time: now.toISOString(), level: 'info', context: 'HTTP', ...line });
}

declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string;
  }
}

/**
 * Gives every request an id (returned in the x-request-id header and in error bodies)
 * and logs one line per request. Bodies, headers and tokens are never logged.
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  req.requestId = id;
  res.setHeader('x-request-id', id);

  const started = Date.now();
  res.on('finish', () => {
    const line = formatRequestLog(
      { requestId: id, method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode, durationMs: Date.now() - started },
      process.env.NODE_ENV === 'production',
    );
    if (process.env.NODE_ENV === 'production') process.stdout.write(`${line}\n`);
    else logger.log(line);
  });
  next();
}
