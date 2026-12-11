import { ulaanbaatarIso } from './ulaanbaatar.js';

describe('ulaanbaatarIso', () => {
  it('writes the same instant as Ulaanbaatar wall time, across midnight', () => {
    const iso = ulaanbaatarIso(new Date('2026-12-31T16:30:00Z'));
    expect(iso).toBe('2027-01-01T00:30:00.000+08:00');
    expect(Date.parse(iso)).toBe(Date.parse('2026-12-31T16:30:00Z'));
  });
});
