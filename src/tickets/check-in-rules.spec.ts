import { describe, expect, it } from 'vitest';
import { gateOpen } from './check-in-rules.js';

describe('gateOpen (D-37)', () => {
  const startsAt = new Date('2026-12-31T20:00:00+08:00');

  it('opens exactly 6 hours before the start and stays open after it', () => {
    expect(gateOpen(startsAt, new Date('2026-12-31T13:59:59.999+08:00'))).toBe(
      false,
    );
    expect(gateOpen(startsAt, new Date('2026-12-31T14:00:00+08:00'))).toBe(
      true,
    );
    expect(gateOpen(startsAt, new Date('2027-01-01T03:00:00+08:00'))).toBe(
      true,
    );
  });
});
