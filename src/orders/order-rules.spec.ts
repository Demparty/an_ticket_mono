import { Problem } from '../platform/problems/problem.js';
import {
  checkHold,
  latePaymentFits,
  seatsFit,
  maskEmail,
  maskPhone,
  normalizePhone,
  type HoldRequest,
} from './order-rules.js';

const open: HoldRequest = {
  now: new Date('2026-12-20T00:00:00Z'),
  salesOpenAt: new Date('2026-12-01T00:00:00Z'),
  salesCloseAt: new Date('2026-12-30T00:00:00Z'),
  capacity: 100,
  buyerLimit: 20,
  seatsTaken: 0,
  buyerTaken: 0,
  quantity: 1,
};

function codeOf(change: Partial<HoldRequest>) {
  try {
    checkHold({ ...open, ...change });
  } catch (error) {
    if (error instanceof Problem) return error.code;
    throw error;
  }
  return 'ok';
}

describe('normalizePhone', () => {
  it.each([
    ['99112233', '99112233'],
    ['+976 9911-2233', '99112233'],
    ['976 99 11 22 33', '99112233'],
    ['(9911) 2233', '99112233'],
  ])('%s → %s', (raw, phone) => {
    expect(normalizePhone(raw)).toBe(phone);
  });

  it.each(['9911223', '991122334', '+1 99112233', 'abcdefgh', '9769911223'])(
    'refuses %s',
    (raw) => {
      expect(normalizePhone(raw)).toBeNull();
    },
  );

  it('keeps an 8-digit number that starts with 976', () => {
    expect(normalizePhone('97611223')).toBe('97611223');
  });
});

describe('masking', () => {
  it('hides enough of the phone and email', () => {
    expect(maskPhone('99112233')).toBe('99**22**');
    expect(maskEmail('bat@gmail.com')).toBe('b***@gmail.com');
  });
});

describe('checkHold', () => {
  it('allows 12+8 at limit 20 and refuses 12+9 (§2.4)', () => {
    expect(codeOf({ buyerTaken: 12, quantity: 8 })).toBe('ok');
    expect(codeOf({ buyerTaken: 12, quantity: 9 })).toBe('buyer_limit_reached');
  });

  it('allows 5 at limit 5 and refuses 6 as bad input (§2.2)', () => {
    expect(codeOf({ buyerLimit: 5, quantity: 5 })).toBe('ok');
    expect(codeOf({ buyerLimit: 5, quantity: 6 })).toBe('validation_failed');
  });

  it('names how many more the buyer may take', () => {
    try {
      checkHold({ ...open, buyerTaken: 18, quantity: 3 });
    } catch (error) {
      expect(error).toBeInstanceOf(Problem);
      if (error instanceof Problem)
        expect(error.errors[0].params).toEqual({ remaining: 2 });
    }
  });

  it('holds the last seats whole, never part of a request', () => {
    expect(codeOf({ seatsTaken: 98, quantity: 2 })).toBe('ok');
    expect(codeOf({ seatsTaken: 98, quantity: 3 })).toBe('sold_out');
  });

  it('opens at salesOpenAt and closes at salesCloseAt', () => {
    expect(codeOf({ now: open.salesOpenAt })).toBe('ok');
    expect(codeOf({ now: new Date(open.salesOpenAt.getTime() - 1) })).toBe(
      'sales_not_open',
    );
    expect(codeOf({ now: open.salesCloseAt })).toBe('sales_closed');
  });
});

describe('latePaymentFits (D-26)', () => {
  const late = {
    quantity: 3,
    capacity: 10,
    buyerLimit: 5,
    seatsTaken: 7,
    buyerTaken: 2,
  };

  it('fits exactly at the seats and the buyer limit', () => {
    expect(latePaymentFits(late)).toBe(true);
  });

  it('checks seats alone for a manual issue (D-30)', () => {
    const overLimit = { ...late, buyerTaken: 5 };
    expect(latePaymentFits(overLimit)).toBe(false);
    expect(seatsFit(overLimit)).toBe(true);
    expect(seatsFit({ ...late, seatsTaken: 8 })).toBe(false);
  });

  it('does not fit one seat or one ticket over', () => {
    expect(latePaymentFits({ ...late, seatsTaken: 8 })).toBe(false);
    expect(latePaymentFits({ ...late, buyerTaken: 3 })).toBe(false);
  });
});
