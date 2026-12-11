import {
  optionalInstant,
  optionalInteger,
  optionalText,
  requireInstant,
  requireInteger,
  requireText,
} from '../../platform/input/body.js';
import { Problem } from '../../platform/problems/problem.js';
import type { EventPatch, NewEvent } from '../services/events.service.js';

const MAX_NAME_LENGTH = 200;
const MAX_LOCATION_LENGTH = 300;

/** Trimmed, and not only spaces (the database refuses a blank name or location). */
function present(field: string, value: string) {
  const trimmed = value.trim();
  if (!trimmed) throw Problem.field(field, 'required');
  return trimmed;
}

function presentIfSent(field: string, value: string | undefined) {
  return value === undefined ? undefined : present(field, value);
}

export function parseNewEvent(body: unknown): NewEvent {
  return {
    name: present('name', requireText(body, 'name', MAX_NAME_LENGTH)),
    location: present(
      'location',
      requireText(body, 'location', MAX_LOCATION_LENGTH),
    ),
    startsAt: requireInstant(body, 'startsAt'),
    capacity: requireInteger(body, 'capacity', 1),
    salesOpenAt: requireInstant(body, 'salesOpenAt'),
    salesCloseAt: requireInstant(body, 'salesCloseAt'),
    buyerLimit: optionalInteger(body, 'buyerLimit', 1),
    price: optionalInteger(body, 'price', 1),
  };
}

/** Only the fields sent change; an empty patch is refused (minProperties: 1). */
export function parseEventPatch(body: unknown): EventPatch {
  const patch = {
    name: presentIfSent('name', optionalText(body, 'name', MAX_NAME_LENGTH)),
    location: presentIfSent(
      'location',
      optionalText(body, 'location', MAX_LOCATION_LENGTH),
    ),
    startsAt: optionalInstant(body, 'startsAt'),
    capacity: optionalInteger(body, 'capacity', 1),
    salesOpenAt: optionalInstant(body, 'salesOpenAt'),
    salesCloseAt: optionalInstant(body, 'salesCloseAt'),
    buyerLimit: optionalInteger(body, 'buyerLimit', 1),
    price: optionalInteger(body, 'price', 1),
  };
  if (Object.values(patch).every((value) => value === undefined))
    throw new Problem(422, 'validation_failed');
  return patch;
}
