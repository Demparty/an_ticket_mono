import { fieldOf } from '../../platform/input/body.js';
import { Problem } from '../../platform/problems/problem.js';

/** openapi.yaml attendeeName maxLength; the database CHECK keeps the same bound. */
const MAX_ATTENDEE_NAME_LENGTH = 100;

/** `attendeeName`: a trimmed name, or null to clear it (D-31). Missing or blank is 422. */
export function parseAttendeeName(body: unknown): string | null {
  const value = fieldOf(body, 'attendeeName');
  if (value === null) return null;
  if (typeof value !== 'string')
    throw Problem.field('attendeeName', 'required');
  const name = value.trim();
  if (!name) throw Problem.field('attendeeName', 'required');
  // PostgreSQL text refuses NUL (a 500 otherwise); no other control character belongs in a name.
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
  if (/[\u0000-\u001f\u007f]/.test(name))
    throw Problem.field('attendeeName', 'invalid_format');
  if (name.length > MAX_ATTENDEE_NAME_LENGTH)
    throw Problem.field('attendeeName', 'too_long', {
      max: MAX_ATTENDEE_NAME_LENGTH,
    });
  return name;
}
