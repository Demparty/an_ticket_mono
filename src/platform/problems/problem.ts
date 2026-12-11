import { HttpException } from '@nestjs/common';
import type { FieldCode, ProblemCode } from './messages.js';

/** A field the client should mark: `field` is the request property, `code` the stable key from messages.mn.json. */
export interface FieldError {
  field: string;
  code: FieldCode;
  params?: Record<string, unknown>;
}

/** RFC 9457 body every error leaves as. Codes are stable: renaming one breaks the frontend. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: ProblemCode;
  detail: string | null;
  requestId: string | null;
  /** Each field error with its Mongolian message filled in. */
  errors: (FieldError & { message: string })[];
}

/** Thrown by services for an expected failure; the filter turns it into a ProblemDetails body. */
export class Problem extends HttpException {
  constructor(
    status: number,
    readonly code: ProblemCode,
    readonly detail: string | null = null,
    readonly errors: FieldError[] = [],
    {
      cause,
      headers = {},
    }: { cause?: unknown; headers?: Record<string, string> } = {},
  ) {
    super(code, status, { cause });
    this.headers = headers;
  }

  /** Sent with the error, e.g. Retry-After on 429. */
  readonly headers: Record<string, string>;

  /** 503 when a transaction could not start or finish in time under load; the client retries shortly. */
  static busy() {
    return new Problem(503, 'busy', null, [], {
      headers: { 'Retry-After': '2' },
    });
  }

  /** 429 telling the client to wait until `untilMs` (whole seconds, at least one). */
  static rateLimited(untilMs: number, nowMs: number) {
    const seconds = Math.max(1, Math.ceil((untilMs - nowMs) / 1000));
    return new Problem(429, 'rate_limited', null, [], {
      headers: { 'Retry-After': String(seconds) },
    });
  }

  /** 422 naming the one request field at fault. */
  static field(
    field: string,
    code: FieldCode,
    params?: Record<string, unknown>,
  ) {
    return new Problem(422, 'validation_failed', null, [
      params ? { field, code, params } : { field, code },
    ]);
  }
}
