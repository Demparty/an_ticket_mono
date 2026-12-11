import { NotFoundException } from '@nestjs/common';
import { load } from 'js-yaml';
import { readFileSync } from 'node:fs';
import { Prisma } from '../../generated/prisma/client.js';
import catalog from './messages.mn.json' with { type: 'json' };
import { Problem } from './problem.js';
import { fieldOf } from '../input/body.js';
import { busyIfTimedOut, toProblem } from './problem.filter.js';

describe('toProblem', () => {
  it('keeps a Problem with its Mongolian title and field messages', () => {
    expect(toProblem(Problem.field('email', 'required'), 'r1')).toEqual({
      type: '/errors/validation_failed',
      title: 'Оруулсан мэдээлэл буруу байна',
      status: 422,
      code: 'validation_failed',
      detail: null,
      requestId: 'r1',
      errors: [{ field: 'email', code: 'required', message: 'Заавал бөглөнө' }],
    });
  });

  it("names Nest's own errors by status", () => {
    expect(toProblem(new NotFoundException(), null)).toMatchObject({
      status: 404,
      code: 'not_found',
    });
  });

  it('hides an unexpected error behind internal_error', () => {
    const body = toProblem(new Error('password=secret'), 'r2');
    expect(body).toMatchObject({ status: 500, code: 'internal_error' });
    expect(JSON.stringify(body)).not.toContain('secret');
  });
});

describe('transaction timeouts', () => {
  it('turns P2028 into 503 busy with Retry-After, and leaves other errors alone', () => {
    const busy = busyIfTimedOut(
      new Prisma.PrismaClientKnownRequestError('timed out', {
        code: 'P2028',
        clientVersion: 'test',
      }),
    );
    expect(busy).toBeInstanceOf(Problem);
    expect(toProblem(busy, null)).toMatchObject({ status: 503, code: 'busy' });
    expect(busy instanceof Problem && busy.headers).toEqual({
      'Retry-After': '2',
    });
    const other = new Error('x');
    expect(busyIfTimedOut(other)).toBe(other);
  });
});

describe('the contract', () => {
  it('lists exactly the catalog codes, so the frontend can branch on every one', () => {
    const spec: unknown = load(readFileSync('openapi/openapi.yaml', 'utf8'));
    const problem = ['components', 'schemas', 'Problem', 'properties'].reduce(
      fieldOf,
      spec,
    );
    const codes = (path: string[]) => {
      const values = [...path, 'enum'].reduce(fieldOf, problem);
      return Array.isArray(values) ? values.map(String).sort() : [];
    };
    expect(codes(['code'])).toEqual(Object.keys(catalog.problems).sort());
    expect(codes(['errors', 'items', 'properties', 'code'])).toEqual(
      Object.keys(catalog.fields).sort(),
    );
  });
});
