import { requireText } from '../../platform/input/body.js';
import { Problem } from '../../platform/problems/problem.js';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '../password.js';

const MAX_EMAIL_LENGTH = 254;

/** An email as stored and compared: trimmed and lower-cased, so sign-in and uniqueness ignore case. */
export function parseEmail(body: unknown, field = 'email'): string {
  return requireText(body, field, MAX_EMAIL_LENGTH).trim().toLowerCase();
}

/** An email for a new account: also has to look like one. Sign-in skips this so a typo answers 401 like any wrong email. */
export function parseNewEmail(body: unknown, field = 'email'): string {
  const email = parseEmail(body, field);
  if (!/^[^\s@]+@[^\s@]+$/.test(email))
    throw Problem.field(field, 'invalid_format');
  return email;
}

/** A password being checked: any length the hasher accepts. */
export function parsePassword(body: unknown, field: string): string {
  return requireText(body, field, MAX_PASSWORD_LENGTH);
}

/** A password being set: 10 to 1024 characters (D-17). */
export function parseNewPassword(body: unknown, field: string): string {
  const password = parsePassword(body, field);
  if (password.length < MIN_PASSWORD_LENGTH)
    throw Problem.field(field, 'too_short', { min: MIN_PASSWORD_LENGTH });
  return password;
}
