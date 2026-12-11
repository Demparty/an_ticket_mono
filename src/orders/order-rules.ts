import { Problem } from '../platform/problems/problem.js';

/** D-20: a hold lasts this long. */
export const HOLD_MS = 15 * 60 * 1000;

/**
 * A Mongolian number as stored and compared (D-19): spaces, dashes, dots, brackets and a +976 / 976 prefix
 * dropped; null unless 8 digits remain.
 */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/[\s\-.()]/g, '');
  if (digits.startsWith('+976')) digits = digits.slice(4);
  else if (digits.length === 11 && digits.startsWith('976'))
    digits = digits.slice(3);
  return /^\d{8}$/.test(digits) ? digits : null;
}

/** 99112233 → 99**22**: enough for the buyer to recognise, not enough to call (D-23). */
export const maskPhone = (phone: string) =>
  `${phone.slice(0, 2)}**${phone.slice(4, 6)}**`;

/** bat@gmail.com → b***@gmail.com (D-23). */
export function maskEmail(email: string) {
  const at = email.lastIndexOf('@');
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

export interface HoldRequest {
  now: Date;
  salesOpenAt: Date;
  salesCloseAt: Date;
  capacity: number;
  buyerLimit: number;
  /** Seats paid or under a valid hold, across all buyers. */
  seatsTaken: number;
  /** Seats this phone already paid for or holds. */
  buyerTaken: number;
  quantity: number;
}

/**
 * Whether the whole quantity can be held (§2.4, §2.5): open window, within the buyer's limit, and seats left.
 * Never a partial hold. A quantity above the EVENT's limit is bad input (422, §2.2); the rest are the contract's 409s.
 */
export function checkHold(r: HoldRequest) {
  if (r.now < r.salesOpenAt) throw new Problem(409, 'sales_not_open');
  if (r.now >= r.salesCloseAt) throw new Problem(409, 'sales_closed');
  if (r.quantity > r.buyerLimit)
    throw Problem.field('quantity', 'out_of_range', {
      min: 1,
      max: r.buyerLimit,
    });
  const remaining = Math.max(0, r.buyerLimit - r.buyerTaken);
  if (r.quantity > remaining)
    throw new Problem(409, 'buyer_limit_reached', null, [
      { field: 'quantity', code: 'buyer_limit_reached', params: { remaining } },
    ]);
  if (r.quantity > r.capacity - r.seatsTaken)
    throw new Problem(409, 'sold_out');
}

/** Counted now; the late order's lapsed hold is not among the seats taken. */
export type LatePayment = Pick<
  HoldRequest,
  'quantity' | 'capacity' | 'buyerLimit' | 'seatsTaken' | 'buyerTaken'
>;

/** Whether the order's seats are still free (an admin's manual issue checks only this, D-30). */
export const seatsFit = (
  p: Pick<LatePayment, 'quantity' | 'capacity' | 'seatsTaken'>,
) => p.quantity <= p.capacity - p.seatsTaken;

/** D-26: a payment after the hold lapsed takes its seats only if they and the buyer's limit still allow it. */
export const latePaymentFits = (p: LatePayment) =>
  seatsFit(p) && p.quantity <= p.buyerLimit - p.buyerTaken;
