import { Problem } from '../platform/problems/problem.js';

/** D-07: a buyer may hold at most this many tickets unless the admin sets otherwise. */
export const DEFAULT_BUYER_LIMIT = 20;

export interface EventSchedule {
  startsAt: Date;
  capacity: number;
  salesOpenAt: Date;
  salesCloseAt: Date;
  buyerLimit: number;
}

/**
 * The rules an EVENT's settings must keep together (D-07, D-18), checked on the values after a change.
 * `buyerLimitSent` says whether the caller set the limit, so a too-small capacity is blamed on capacity.
 * The database CHECKs repeat them; this names the field for the admin.
 */
export function checkEventRules(event: EventSchedule, buyerLimitSent: boolean) {
  if (event.salesCloseAt <= event.salesOpenAt)
    throw Problem.field('salesCloseAt', 'must_be_after', {
      other: 'salesOpenAt',
      label: 'Захиалга нээгдэх цаг',
    });
  if (event.salesCloseAt > event.startsAt)
    throw Problem.field('salesCloseAt', 'must_not_be_after', {
      other: 'startsAt',
      label: 'EVENT эхлэх цаг',
    });
  if (event.buyerLimit > event.capacity)
    throw buyerLimitSent
      ? Problem.field('buyerLimit', 'out_of_range', {
          min: 1,
          max: event.capacity,
        })
      : Problem.field('capacity', 'out_of_range', { min: event.buyerLimit });
}
