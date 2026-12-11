import { Problem } from '../problems/problem.js';

// ponytail: hand-checked JSON bodies; validate against openapi.yaml once forms grow past a few fields.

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
