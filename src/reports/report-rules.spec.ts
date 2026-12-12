import { describe, expect, it } from 'vitest';
import { ulaanbaatarIso } from '../platform/time/ulaanbaatar.js';
import {
  attendanceRate,
  periodOf,
  quantityCounts,
  salesSeries,
  seriesFits,
} from './report-rules.js';

describe('periodOf', () => {
  it('covers whole Ulaanbaatar days, both ends included', () => {
    const { start, end } = periodOf('2026-12-25', '2026-12-26');
    expect(ulaanbaatarIso(start)).toBe('2026-12-25T00:00:00.000+08:00');
    expect(ulaanbaatarIso(end)).toBe('2026-12-27T00:00:00.000+08:00');
  });
});

describe('salesSeries', () => {
  const span = periodOf('2026-12-25', '2026-12-26');
  const sale = (iso: string, quantity: number) => ({
    soldAt: new Date(iso),
    quantity,
    amount: quantity * 100_000,
  });

  it('groups by Ulaanbaatar day with empty days as 0', () => {
    const series = salesSeries(
      [
        sale('2026-12-25T23:59:00+08:00', 12),
        sale('2026-12-25T00:00:00+08:00', 8),
      ],
      'day',
      span,
    );
    expect(
      series.map((p) => [ulaanbaatarIso(p.start), p.tickets, p.revenue]),
    ).toEqual([
      ['2026-12-25T00:00:00.000+08:00', 20, 2_000_000],
      ['2026-12-26T00:00:00.000+08:00', 0, 0],
    ]);
  });

  it('has 48 hours for two days and widens to a sale outside the span', () => {
    expect(salesSeries([], 'hour', span)).toHaveLength(48);
    const late = salesSeries(
      [sale('2026-12-28T10:00:00+08:00', 1)],
      'day',
      span,
    );
    expect(late).toHaveLength(4);
    expect(late[3].tickets).toBe(1);
  });

  it('zero-fills a span whose end falls before its start (from after the sales window)', () => {
    const after = { start: span.end, end: span.start };
    expect(salesSeries([], 'day', after)).toHaveLength(1);
  });
});

describe('seriesFits', () => {
  it('allows a quarter by the hour and ten years by the day, not more', () => {
    expect(seriesFits(periodOf('2026-10-01', '2026-12-31'), 'hour')).toBe(true);
    expect(seriesFits(periodOf('2026-01-01', '2026-12-31'), 'hour')).toBe(
      false,
    );
    expect(seriesFits(periodOf('0001-01-01', '9999-12-31'), 'day')).toBe(false);
  });
  it('checks new buckets added for sales outside the original window', () => {
    const span = periodOf('2026-01-01', '2026-01-03');
    const late = {
      soldAt: new Date('2026-07-01T12:00:00Z'),
      quantity: 1,
      amount: 100,
    };
    expect(seriesFits(span, 'hour')).toBe(true);
    expect(seriesFits(span, 'hour', [late])).toBe(false);
    expect(seriesFits(span, 'day', [late])).toBe(true);
  });
});

describe('quantityCounts', () => {
  it('lists every count up to the limit, and a larger past order too', () => {
    expect(quantityCounts([12, 8], 20)).toHaveLength(20);
    expect(quantityCounts([12, 8], 20)[11]).toEqual({
      quantity: 12,
      orders: 1,
    });
    expect(quantityCounts([7], 5).at(-1)).toEqual({ quantity: 7, orders: 1 });
  });
  it('bounds zero buckets but keeps observed quantities above the bound', () => {
    const counts = quantityCounts([500, 500, 201], 2_147_483_647);
    expect(counts).toHaveLength(202);
    expect(counts.slice(-2)).toEqual([
      { quantity: 201, orders: 1 },
      { quantity: 500, orders: 2 },
    ]);
  });
});

describe('attendanceRate', () => {
  it('is 5% for 1 of 20, one decimal, and null with nothing issued', () => {
    expect(attendanceRate(1, 20)).toBe(5);
    expect(attendanceRate(1, 3)).toBe(33.3);
    expect(attendanceRate(0, 0)).toBeNull();
  });
});
