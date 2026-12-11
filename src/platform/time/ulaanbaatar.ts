// Mongolia has kept UTC+8 all year since 2017; if it brings back summer time, this becomes a zone lookup.
const OFFSET_MS = 8 * 60 * 60 * 1000;

/** An instant as Ulaanbaatar wall time with its offset: 2026-12-31T20:00:00.000+08:00. */
export function ulaanbaatarIso(instant: Date): string {
  return new Date(instant.getTime() + OFFSET_MS)
    .toISOString()
    .replace('Z', '+08:00');
}
