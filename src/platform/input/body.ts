import { Problem } from '../problems/problem.js';

// ponytail: hand-checked JSON bodies; validate against openapi.yaml once forms grow past a few fields.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Any uuid spelling, upper or lower case; a malformed one must not reach a uuid column (a 500). */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/** A field of a parsed JSON value, or undefined when the value is not an object or lacks it. */
export function fieldOf(body: unknown, field: string): unknown {
  if (typeof body !== 'object' || body === null || !Object.hasOwn(body, field))
    return undefined;
  return Reflect.get(body, field);
}

function text(field: string, value: unknown, maxLength: number) {
  if (typeof value !== 'string' || value.length === 0)
    throw Problem.field(field, 'required');
  if (value.length > maxLength)
    throw Problem.field(field, 'too_long', { max: maxLength });
  // PostgreSQL text cannot hold NUL: refused here as a field error, not a 500 from the database.
  if (value.includes('\u0000')) throw Problem.field(field, 'invalid_format');
  return value;
}

/** A non-empty string field of a JSON body, or 422 naming the field. */
export function requireText(body: unknown, field: string, maxLength = 256) {
  return text(field, fieldOf(body, field), maxLength);
}

/** For PATCH: absent → undefined (keep), else a non-empty string; null is refused. */
export function optionalText(body: unknown, field: string, maxLength = 256) {
  const value = fieldOf(body, field);
  return value === undefined ? undefined : text(field, value, maxLength);
}

/** For PATCH: absent → undefined (keep), else a boolean. */
export function optionalBoolean(body: unknown, field: string) {
  const value = fieldOf(body, field);
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean')
    throw Problem.field(field, 'boolean_expected');
  return value;
}

/** For PATCH: absent → undefined (keep), else one of `allowed`. */
export function optionalEnum<T extends string>(
  body: unknown,
  field: string,
  allowed: readonly T[],
): T | undefined {
  const value = fieldOf(body, field);
  if (value === undefined) return undefined;
  const match = allowed.find((item) => item === value);
  if (match === undefined)
    throw Problem.field(field, 'unknown_value', { allowed });
  return match;
}

/** A required field whose value must be one of `allowed`. */
export function requireEnum<T extends string>(
  body: unknown,
  field: string,
  allowed: readonly T[],
): T {
  const value = optionalEnum(body, field, allowed);
  if (value === undefined) throw Problem.field(field, 'required');
  return value;
}

// Columns are PostgreSQL integer; a larger value would fail in the database instead of here.
export const MAX_INTEGER = 2_147_483_647;

function integer(field: string, value: unknown, min: number) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value))
    throw Problem.field(field, 'integer_expected');
  if (value < min || value > MAX_INTEGER)
    throw Problem.field(field, 'out_of_range', { min, max: MAX_INTEGER });
  return value;
}

/** A whole number of at least `min`. */
export function requireInteger(body: unknown, field: string, min: number) {
  return integer(field, fieldOf(body, field), min);
}

/** For PATCH: absent → undefined (keep), else a whole number of at least `min`. */
export function optionalInteger(body: unknown, field: string, min: number) {
  const value = fieldOf(body, field);
  return value === undefined ? undefined : integer(field, value, min);
}

// An offset is required: a bare local time would be read in the server's zone, not the sender's.
const INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

function instant(field: string, value: unknown) {
  if (value === undefined || value === null || value === '')
    throw Problem.field(field, 'required');
  if (typeof value !== 'string' || !INSTANT.test(value) || !realDate(value))
    throw Problem.field(field, 'date_expected');
  return new Date(Date.parse(value));
}

/** Date.parse rolls 2026-02-30 over to 2 March; a real date survives the round trip. */
function realDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    !Number.isNaN(Date.parse(value))
  );
}

/** An ISO 8601 date-time with an offset or Z. */
export function requireInstant(body: unknown, field: string) {
  return instant(field, fieldOf(body, field));
}

/** For PATCH: absent → undefined (keep), else an ISO 8601 date-time with an offset. */
export function optionalInstant(body: unknown, field: string) {
  const value = fieldOf(body, field);
  return value === undefined ? undefined : instant(field, value);
}
