/** The gate opens this long before the EVENT starts (D-37); an earlier test scan burns no ticket. */
const GATE_OPENS_BEFORE_MS = 6 * 60 * 60 * 1000;

/** Open from exactly 6 hours before the start; no closing time, the EVENT has no end (D-37). */
export function gateOpen(startsAt: Date, now: Date): boolean {
  return now.getTime() >= startsAt.getTime() - GATE_OPENS_BEFORE_MS;
}
