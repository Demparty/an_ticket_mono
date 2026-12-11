import { fieldOf, requireText } from '../../platform/input/body.js';
import { Problem } from '../../platform/problems/problem.js';

/** openapi.yaml code maxLength: a ticket page URL is far shorter. */
const MAX_CODE_LENGTH = 512;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Scan {
  /** What the camera read, trimmed: scanners may add a newline. */
  code: string;
  /** Lower-cased, as PostgreSQL returns a uuid, so a retry compares equal. */
  scanId: string;
}

export function parseScan(body: unknown): Scan {
  const code = requireText(body, 'code', MAX_CODE_LENGTH).trim();
  const scanId = fieldOf(body, 'scanId');
  if (typeof scanId !== 'string') throw Problem.field('scanId', 'required');
  if (!UUID.test(scanId)) throw Problem.field('scanId', 'invalid_format');
  return { code, scanId: scanId.toLowerCase() };
}
