import { createHmac, timingSafeEqual } from 'node:crypto';
import { onlineSalesEnabled } from '../platform/online-sales.js';

/** A signature further than this from our clock is refused (callback.md). */
const MAX_SKEW_SECONDS = 5 * 60;

/**
 * Checks Verify.MN's `x-verify-signature: t=<unix seconds>,s=<hex>` header: s = HMAC-SHA256(secret,
 * "<t>.<path>?<query>") over the URL exactly as received, still percent-encoded (verify-mn-api.md §3).
 */
export class CallbackSignature {
  /** Several secrets while one is rotated out (callback.md); none → every callback is refused. */
  constructor(private readonly secrets: string[]) {}

  /** VERIFY_WEBHOOK_SECRET, comma-separated during a rotation. */
  static fromEnv(env: NodeJS.ProcessEnv = process.env): CallbackSignature {
    if (!onlineSalesEnabled(env)) return new CallbackSignature([]);
    const secrets = (env.VERIFY_WEBHOOK_SECRET ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      env.NODE_ENV === 'production' &&
      (secrets.length === 0 || secrets.some((secret) => secret.length < 32))
    )
      throw new Error(
        'VERIFY_WEBHOOK_SECRET must contain only secrets of at least 32 characters in production',
      );
    return new CallbackSignature(secrets);
  }

  /** `rawUrl` is the request target as received: path and query, not decoded. */
  isValid(header: unknown, rawUrl: string, now = new Date()): header is string {
    if (typeof header !== 'string') return false;
    const match = /^t=(\d{1,12}),s=([0-9a-f]{64})$/.exec(header.trim());
    if (!match) return false;
    const [, t, s] = match;
    if (Math.abs(now.getTime() / 1000 - Number(t)) > MAX_SKEW_SECONDS)
      return false;
    const given = Buffer.from(s, 'hex');
    return this.secrets.some((secret) =>
      timingSafeEqual(given, signCallback(secret, t, rawUrl)),
    );
  }
}

/** The signature Verify.MN computes; exported for tests that play Verify.MN. */
export function signCallback(
  secret: string,
  t: string,
  rawUrl: string,
): Buffer {
  return createHmac('sha256', secret).update(`${t}.${rawUrl}`).digest();
}
