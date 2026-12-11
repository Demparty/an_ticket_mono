import { Problem } from '../../platform/problems/problem.js';
import { requireText } from '../../platform/input/body.js';

/** openapi.yaml Resolution.reason maxLength; the database CHECK keeps the same bound. */
const MAX_REASON_LENGTH = 500;

/** The admin's reason for resolving a mismatch (D-24): required, trimmed. */
export function parseResolution(body: unknown) {
  const reason = requireText(body, 'reason', MAX_REASON_LENGTH).trim();
  if (!reason) throw Problem.field('reason', 'required');
  return { reason };
}
