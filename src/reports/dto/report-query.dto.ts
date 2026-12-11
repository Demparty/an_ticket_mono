import type { OrderStatus } from '../../generated/prisma/client.js';
import { fieldOf, optionalEnum } from '../../platform/input/body.js';
import { Problem } from '../../platform/problems/problem.js';
import {
  ulaanbaatarDate,
  ulaanbaatarMidnight,
} from '../../platform/time/ulaanbaatar.js';
import type { Bucket } from '../report-rules.js';

const ORDER_STATUSES = [
  'reserved',
  'paid',
  'expired',
] as const satisfies readonly OrderStatus[];
/** openapi.yaml PageSize. */
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
/** A page past this is a typo, not a table; the regex below allows its six digits. */
const MAX_PAGE = 100_000;
/** openapi.yaml search maxLength: an e-mail address at most. */
const MAX_SEARCH_LENGTH = 254;

export interface Dates {
  from?: string;
  to?: string;
}

export interface Paging {
  page: number;
  pageSize: number;
}

/** A query value as sent once; `?a=1&a=2` or `a[b]=1` is not a value this API takes. */
function text(query: unknown, field: string): string | undefined {
  const value = fieldOf(query, field);
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value === '')
    throw Problem.field(field, 'invalid_format');
  return value;
}

function oneOf<T extends string>(
  query: unknown,
  field: string,
  allowed: readonly T[],
): T | undefined {
  // text() first: optionalEnum alone would call an array or object an unknown value, not a malformed one.
  text(query, field);
  return optionalEnum(query, field, allowed);
}

/** A real calendar day, 2026-12-25: 2026-02-30 is refused, not rolled over. */
function day(query: unknown, field: string): string | undefined {
  const value = text(query, field);
  if (value === undefined) return undefined;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    ulaanbaatarDate(ulaanbaatarMidnight(value)) !== value
  )
    throw Problem.field(field, 'invalid_format');
  return value;
}

function count(query: unknown, field: string, fallback: number, max: number) {
  const value = text(query, field);
  if (value === undefined) return fallback;
  const n = /^\d{1,6}$/.test(value) ? Number(value) : NaN;
  if (!(n >= 1 && n <= max))
    throw Problem.field(field, 'out_of_range', { min: 1, max });
  return n;
}

/** `from`/`to` (Ulaanbaatar days, both included); `to` before `from` is 422. */
export function parseDates(query: unknown): Dates {
  const from = day(query, 'from');
  const to = day(query, 'to');
  if (from && to && from > to) throw Problem.field('to', 'out_of_range');
  return { from, to };
}

export function parseBucket(query: unknown): Bucket {
  return oneOf(query, 'bucket', ['day', 'hour'] as const) ?? 'day';
}

export function parsePaging(query: unknown): Paging {
  return {
    page: count(query, 'page', 1, MAX_PAGE),
    pageSize: count(query, 'pageSize', DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE),
  };
}

export function parseOrderFilter(query: unknown) {
  const search = text(query, 'search')?.trim();
  // Blank, or a control character (PostgreSQL text refuses NUL: a 500 otherwise).
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
  if (search !== undefined && (!search || /[\u0000-\u001f\u007f]/.test(search)))
    throw Problem.field('search', 'invalid_format');
  if (search && search.length > MAX_SEARCH_LENGTH)
    throw Problem.field('search', 'too_long', { max: MAX_SEARCH_LENGTH });
  return { status: oneOf(query, 'status', ORDER_STATUSES), search };
}

export function parseAttended(query: unknown): boolean | undefined {
  const value = oneOf(query, 'attended', ['true', 'false'] as const);
  return value === undefined ? undefined : value === 'true';
}
