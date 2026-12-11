import {
  ulaanbaatarDate,
  ulaanbaatarIso,
  ulaanbaatarMidnight,
} from './ulaanbaatar.js';

describe('ulaanbaatarIso', () => {
  it('writes the same instant as Ulaanbaatar wall time, across midnight', () => {
    const iso = ulaanbaatarIso(new Date('2026-12-31T16:30:00Z'));
    expect(iso).toBe('2027-01-01T00:30:00.000+08:00');
    expect(Date.parse(iso)).toBe(Date.parse('2026-12-31T16:30:00Z'));
  });
});

describe('ulaanbaatarMidnight and ulaanbaatarDate', () => {
  it('start a day at 16:00 UTC the day before and read it back', () => {
    const midnight = ulaanbaatarMidnight('2027-01-01');
    expect(midnight.toISOString()).toBe('2026-12-31T16:00:00.000Z');
    expect(ulaanbaatarDate(midnight)).toBe('2027-01-01');
    expect(ulaanbaatarDate(new Date(midnight.getTime() - 1))).toBe(
      '2026-12-31',
    );
  });
});
