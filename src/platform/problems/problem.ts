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
    options: { cause?: unknown } = {},
  ) {
    super(code, status, options);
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
