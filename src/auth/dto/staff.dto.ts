import { STAFF_ROLES } from '../../platform/http/principal.js';
import {
  optionalBoolean,
  optionalEnum,
  optionalText,
  requireEnum,
  requireText,
} from '../../platform/input/body.js';
import { Problem } from '../../platform/problems/problem.js';
import type { NewStaff, StaffPatch } from '../services/staff.service.js';
import { parseNewEmail, parseNewPassword } from './credentials.js';

const MAX_NAME_LENGTH = 200;

export function parseNewStaff(body: unknown): NewStaff {
  return {
    email: parseNewEmail(body),
    name: requireText(body, 'name', MAX_NAME_LENGTH),
    role: requireEnum(body, 'role', STAFF_ROLES),
    password: parseNewPassword(body, 'password'),
  };
}

/** Only the fields sent change; an empty patch is refused (minProperties: 1). */
export function parseStaffPatch(body: unknown): StaffPatch {
  const patch = {
    name: optionalText(body, 'name', MAX_NAME_LENGTH),
    role: optionalEnum(body, 'role', STAFF_ROLES),
    disabled: optionalBoolean(body, 'disabled'),
  };
  if (Object.values(patch).every((value) => value === undefined))
    throw new Problem(422, 'validation_failed');
  return patch;
}

export function parseStaffPassword(body: unknown) {
  return parseNewPassword(body, 'password');
}
