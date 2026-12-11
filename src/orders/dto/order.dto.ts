import { requireInteger, requireText } from '../../platform/input/body.js';
import { Problem } from '../../platform/problems/problem.js';
import { normalizePhone } from '../order-rules.js';

const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
// Room for +976, spaces and dashes around the 8 digits.
const MAX_PHONE_INPUT_LENGTH = 32;

export interface OrderInput {
  lastName: string;
  firstName: string;
  email: string;
  phone: string;
  quantity: number;
}

function name(body: unknown, field: string) {
  const value = requireText(body, field, MAX_NAME_LENGTH).trim();
  if (!value) throw Problem.field(field, 'required');
  return value;
}

/** The buyer's four fields and the quantity (§2.2); the limit and seats are checked against the EVENT later. */
export function parseOrderInput(body: unknown): OrderInput {
  const email = requireText(body, 'email', MAX_EMAIL_LENGTH)
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw Problem.field('email', 'invalid_format');
  const phone = normalizePhone(
    requireText(body, 'phone', MAX_PHONE_INPUT_LENGTH),
  );
  if (!phone) throw Problem.field('phone', 'invalid_format');
  return {
    lastName: name(body, 'lastName'),
    firstName: name(body, 'firstName'),
    email,
    phone,
    quantity: requireInteger(body, 'quantity', 1),
  };
}
