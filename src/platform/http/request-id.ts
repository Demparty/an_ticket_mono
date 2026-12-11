import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'X-Request-Id';

export function requestIdOf(res: Response): string | null {
  const header = res.getHeader(REQUEST_ID_HEADER);
  return typeof header === 'string' ? header : null;
}

// A caller may send its own id; anything that could smuggle log lines or grow unbounded is replaced.
const ACCEPTED_ID = /^[\w-]{1,128}$/;

/** Every response carries X-Request-Id, and every log line and error body repeats it (API contract §2). */
export function requestId(req: Request, res: Response, next: NextFunction) {
  const given = req.header(REQUEST_ID_HEADER);
  res.setHeader(
    REQUEST_ID_HEADER,
    given && ACCEPTED_ID.test(given) ? given : randomUUID(),
  );
  next();
}
