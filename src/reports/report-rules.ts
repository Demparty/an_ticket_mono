import {
  ulaanbaatarDate,
  ulaanbaatarMidnight,
} from '../platform/time/ulaanbaatar.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type Bucket = 'day' | 'hour';

/** Ulaanbaatar days `from`..`to`, both included, as the half-open instants [start, end). */
export interface Period {
  start: Date;
  end: Date;
}

export function periodOf(from: string, to: string): Period {
  return {
    start: ulaanbaatarMidnight(from),
    end: new Date(ulaanbaatarMidnight(to).getTime() + DAY_MS),
  };
}

/** The Ulaanbaatar day or hour an instant falls in. */
function bucketStart(instant: Date, bucket: Bucket): number {
  if (bucket === 'hour')
    return Math.floor(instant.getTime() / HOUR_MS) * HOUR_MS;
  return ulaanbaatarMidnight(ulaanbaatarDate(instant)).getTime();
}

export interface Sale {
  soldAt: Date;
  quantity: number;
  amount: number;
}

/**
 * Sales per day or hour over the whole span, empty buckets as 0, so a chart draws it as is. The span is the
 * filter, else the sales window widened to any sale outside it (a late payment sells after the close).
 */
export function salesSeries(
  sales: Sale[],
  bucket: Bucket,
  span: Period,
): { start: Date; tickets: number; revenue: number }[] {
  const times = sales.map((s) => s.soldAt.getTime());
  const first = Math.min(span.start.getTime(), ...times);
  const last = Math.max(span.end.getTime() - 1, ...times);
  const step = bucket === 'hour' ? HOUR_MS : DAY_MS;
  const series = new Map<number, { tickets: number; revenue: number }>();
  // Days are 24 hours: Ulaanbaatar keeps no summer time.
  for (let at = bucketStart(new Date(first), bucket); at <= last; at += step)
    series.set(at, { tickets: 0, revenue: 0 });
  for (const sale of sales) {
    const point = series.get(bucketStart(sale.soldAt, bucket));
    if (point) {
      point.tickets += sale.quantity;
      point.revenue += sale.amount;
    }
  }
  return [...series].map(([at, point]) => ({ start: new Date(at), ...point }));
}

/** Sold orders by ticket count, every count from 1 to the buyer limit (or a larger past one) shown. */
export function quantityCounts(quantities: number[], buyerLimit: number) {
  const counts = Array.from(
    { length: Math.max(buyerLimit, ...quantities) },
    (_, i) => ({ quantity: i + 1, orders: 0 }),
  );
  for (const q of quantities) counts[q - 1].orders += 1;
  return counts;
}

/** Attended ÷ issued as a percent with one decimal; null («—») before any ticket is issued (§6). */
export function attendanceRate(attended: number, issued: number) {
  return issued === 0 ? null : Math.round((attended * 1000) / issued) / 10;
}
