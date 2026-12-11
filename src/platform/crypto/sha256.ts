import { createHash } from 'node:crypto';

/** SHA-256 hex: how tokens, emails and IPs are kept, so the database never holds the secret. ponytail: an IPv4 hash can be reversed by trying all 2^32 addresses; HMAC with a server key if that matters. */
export const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
