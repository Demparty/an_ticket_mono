import { createHash } from 'node:crypto';

/** SHA-256 hex: how tokens and emails are kept, so the database never holds the secret. */
export const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
