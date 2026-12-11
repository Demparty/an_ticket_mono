import { NotFoundException } from '@nestjs/common';
import { Problem } from './problem.js';
import { toProblem } from './problem.filter.js';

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
