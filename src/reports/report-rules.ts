import {
  ulaanbaatarDate,
  ulaanbaatarMidnight,
} from '../platform/time/ulaanbaatar.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type Bucket = 'day' | 'hour';

/** Ulaanbaatar days `from`..`to`, both included, as the half-open instants [start, end). */
interface Period {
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

/** Longest chart span: a quarter by the hour, ten years by the day; a wider ask is refused, not built. */
const MAX_SPAN_DAYS = { hour: 93, day: 3660 } as const;

export function seriesFits(
  span: Period,
  bucket: Bucket,
  sales: Sale[] = [],
): boolean {
  const { start, end, step } = seriesBounds(sales, bucket, span);
  return end - start + step <= MAX_SPAN_DAYS[bucket] * DAY_MS;
}

interface Sale {
  soldAt: Date;
  quantity: number;
  amount: number;
}

function seriesBounds(sales: Sale[], bucket: Bucket, span: Period) {
  let first = span.start.getTime();
  let last = Math.max(span.end.getTime() - 1, first);
  for (const { soldAt } of sales) {
    first = Math.min(first, soldAt.getTime());
    last = Math.max(last, soldAt.getTime());
  }
  return {
    start: bucketStart(new Date(first), bucket),
    end: bucketStart(new Date(last), bucket),
    step: bucket === 'hour' ? HOUR_MS : DAY_MS,
  };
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
  const { start, end, step } = seriesBounds(sales, bucket, span);
  const series = new Map<number, { tickets: number; revenue: number }>();
  // Days are 24 hours: Ulaanbaatar keeps no summer time.
  for (let at = start; at <= end; at += step)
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

/** Zero-fill ordinary quantities without allocating an array as large as a configured limit. */
export function quantityCounts(quantities: number[], buyerLimit: number) {
  const maxQuantity = quantities.reduce((n, q) => Math.max(n, q), buyerLimit);
  const rows = new Map<number, number>();
  for (let quantity = 1; quantity <= Math.min(maxQuantity, 200); quantity++)
    rows.set(quantity, 0);
  for (const quantity of quantities)
    rows.set(quantity, (rows.get(quantity) ?? 0) + 1);
  return [...rows]
    .sort(([a], [b]) => a - b)
    .map(([quantity, orders]) => ({ quantity, orders }));
}

/** Attended ÷ issued as a percent with one decimal; null («—») before any ticket is issued (§6). */
export function attendanceRate(attended: number, issued: number) {
  return issued === 0 ? null : Math.round((attended * 1000) / issued) / 10;
}
