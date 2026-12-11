// Mongolia has kept UTC+8 all year since 2017; if it brings back summer time, this becomes a zone lookup.
const OFFSET_MS = 8 * 60 * 60 * 1000;

/** An instant as Ulaanbaatar wall time with its offset: 2026-12-31T20:00:00.000+08:00. */
export function ulaanbaatarIso(instant: Date): string {
  return new Date(instant.getTime() + OFFSET_MS)
    .toISOString()
    .replace('Z', '+08:00');
}

/** The instant an Ulaanbaatar calendar day (2026-12-25) begins. */
export function ulaanbaatarMidnight(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00Z`) - OFFSET_MS);
}

/** The Ulaanbaatar calendar day of an instant, as 2026-12-25. */
export function ulaanbaatarDate(instant: Date): string {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}
