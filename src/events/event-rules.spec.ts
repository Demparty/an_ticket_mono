import { Problem } from '../platform/problems/problem.js';
import { checkEventRules, type EventSchedule } from './event-rules.js';

const valid: EventSchedule = {
  startsAt: new Date('2026-12-31T12:00:00Z'),
  capacity: 100,
  salesOpenAt: new Date('2026-12-01T00:00:00Z'),
  salesCloseAt: new Date('2026-12-30T00:00:00Z'),
  buyerLimit: 20,
};

function fieldError(change: Partial<EventSchedule>, buyerLimitSent = false) {
  try {
    checkEventRules({ ...valid, ...change }, buyerLimitSent);
  } catch (error) {
    if (error instanceof Problem) return error.errors[0];
    throw error;
  }
  return null;
}

describe('checkEventRules', () => {
  it('accepts a window that closes exactly when the EVENT starts, and a limit equal to capacity', () => {
    expect(
      fieldError({ salesCloseAt: valid.startsAt, buyerLimit: 100 }),
    ).toBeNull();
  });

  it('refuses a window that closes at or before it opens', () => {
    expect(fieldError({ salesCloseAt: valid.salesOpenAt })).toMatchObject({
      field: 'salesCloseAt',
      code: 'must_be_after',
    });
  });

  it('refuses a window that closes after the EVENT starts (D-18)', () => {
    const later = new Date(valid.startsAt.getTime() + 1);
    expect(fieldError({ salesCloseAt: later })).toMatchObject({
      field: 'salesCloseAt',
      code: 'must_not_be_after',
    });
  });

  it('blames the field the caller changed when the limit exceeds capacity', () => {
    expect(fieldError({ buyerLimit: 101 }, true)).toMatchObject({
      field: 'buyerLimit',
      code: 'out_of_range',
      params: { max: 100 },
    });
    expect(fieldError({ capacity: 19 })).toMatchObject({
      field: 'capacity',
      code: 'out_of_range',
      params: { min: 20 },
    });
  });
});
