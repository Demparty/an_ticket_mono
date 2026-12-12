import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { Prisma } from '../../generated/prisma/client.js';
import { fieldMessage, problemTitle, type ProblemCode } from './messages.js';
import { Problem, type FieldError, type ProblemDetails } from './problem.js';
import { requestIdOf } from '../http/request-id.js';

// Codes for Nest's own codeless errors (unknown route, malformed JSON, ...). Services throw Problem instead.
const CODE_BY_STATUS: Record<number, ProblemCode> = {
  400: 'bad_request',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  422: 'validation_failed',
  429: 'rate_limited',
  503: 'upstream_unavailable',
};

/** Shapes every error as application/problem+json with a stable `code` and the request id. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(thrown: unknown, host: ArgumentsHost) {
    const exception = busyIfTimedOut(thrown);
    if (exception !== thrown)
      this.logger.warn('busy: a transaction timed out waiting under load');
    const response = host.switchToHttp().getResponse<Response>();
    const requestId = requestIdOf(response);
    const body = toProblem(exception, requestId);
    if (exception instanceof Problem)
      for (const [name, value] of Object.entries(exception.headers))
        response.setHeader(name, value);
    if (body.status >= 500 && !(exception instanceof Problem)) {
      // The client sees only the request id; this line is how a reported 500 is found.
      this.logger.error(
        `unhandled error (request ${String(requestId)})`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }
    response
      .status(body.status)
      .type('application/problem+json')
      .setHeader('Cache-Control', 'no-store')
      .send(JSON.stringify(body));
  }
}

/** P2028 (a transaction could not start within maxWait, or outlived its timeout) becomes 503 busy. */
export function busyIfTimedOut(error: unknown): unknown {
  return error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2028'
    ? Problem.busy()
    : error;
}

export function toProblem(
  exception: unknown,
  requestId: string | null,
): ProblemDetails {
  if (exception instanceof Problem) {
    return problem(
      exception.getStatus(),
      exception.code,
      requestId,
      exception.detail,
      exception.errors,
    );
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    return problem(status, CODE_BY_STATUS[status] ?? 'error', requestId);
  }
  // Internal details never reach the client.
  return problem(HttpStatus.INTERNAL_SERVER_ERROR, 'internal_error', requestId);
}

function problem(
  status: number,
  code: ProblemCode,
  requestId: string | null,
  detail: string | null = null,
  errors: FieldError[] = [],
): ProblemDetails {
  return {
    type: `/errors/${code}`,
    title: problemTitle(code),
    status,
    code,
    detail,
    requestId,
    errors: errors.map((e) => ({
      ...e,
      message: fieldMessage(e.code, e.params),
    })),
  };
}
