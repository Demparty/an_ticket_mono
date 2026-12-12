import { createPublicKey, type KeyObject, verify } from 'node:crypto';
import { fieldOf } from '../../platform/input/body.js';
import { onlineSalesEnabled } from '../../platform/online-sales.js';
import { Problem } from '../../platform/problems/problem.js';

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

const KEY_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
const invalidToken = () => new Problem(401, 'invalid_google_token');
const unavailable = () => new Problem(502, 'upstream_unavailable');

export class GoogleIdTokenVerifier {
  private keys?: { expiresAt: number; values: Map<string, KeyObject> };
  private loading?: Promise<Map<string, KeyObject>>;

  constructor(
    private readonly clientIds: string[],
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  static fromEnv(env: NodeJS.ProcessEnv = process.env): GoogleIdTokenVerifier {
    if (!onlineSalesEnabled(env)) return new GoogleIdTokenVerifier([]);
    const clientIds = (env.GOOGLE_CLIENT_IDS ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    if (!clientIds.length && env.NODE_ENV === 'production')
      throw new Error('GOOGLE_CLIENT_IDS is required in production');
    return new GoogleIdTokenVerifier(clientIds);
  }

  async verify(idToken: string): Promise<GoogleProfile> {
    if (!this.clientIds.length) throw unavailable();
    const parts = idToken.split('.');
    if (parts.length !== 3 || parts.some((part) => !/^[\w-]+$/.test(part)))
      throw invalidToken();
    const [header, payload, signature] = parts;
    const metadata = decode(header);
    const kid = text(metadata, 'kid');
    if (text(metadata, 'alg') !== 'RS256' || !kid) throw invalidToken();
    const claims = decode(payload);
    const sub = text(claims, 'sub');
    const email = text(claims, 'email')?.trim().toLowerCase();
    const exp = fieldOf(claims, 'exp');
    if (
      !sub ||
      !email ||
      !ISSUERS.includes(text(claims, 'iss') ?? '') ||
      !this.clientIds.includes(text(claims, 'aud') ?? '') ||
      typeof exp !== 'number' ||
      !Number.isSafeInteger(exp) ||
      exp * 1000 <= Date.now()
    )
      throw invalidToken();

    const key = (await this.publicKeys()).get(kid);
    if (
      !key ||
      !verify(
        'RSA-SHA256',
        Buffer.from(`${header}.${payload}`),
        key,
        Buffer.from(signature, 'base64url'),
      )
    )
      throw invalidToken();
    return {
      sub,
      email,
      emailVerified: fieldOf(claims, 'email_verified') === true,
      name: text(claims, 'name'),
      picture: text(claims, 'picture'),
    };
  }

  private publicKeys() {
    if (this.keys && this.keys.expiresAt > Date.now())
      return Promise.resolve(this.keys.values);
    this.loading ??= this.loadKeys().finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  private async loadKeys() {
    try {
      const response = await this.fetchImpl(KEY_URL, {
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) throw unavailable();
      const body: unknown = await response.json();
      const keys = fieldOf(body, 'keys');
      if (!Array.isArray(keys)) throw unavailable();
      const values = new Map<string, KeyObject>();
      for (const entry of keys as unknown[]) {
        const kid = text(entry, 'kid');
        const n = text(entry, 'n');
        const e = text(entry, 'e');
        if (
          kid &&
          n &&
          e &&
          text(entry, 'kty') === 'RSA' &&
          text(entry, 'alg') === 'RS256'
        )
          values.set(
            kid,
            createPublicKey({ format: 'jwk', key: { kty: 'RSA', n, e } }),
          );
      }
      if (!values.size) throw unavailable();
      const maxAge = response.headers
        .get('cache-control')
        ?.match(/\bmax-age=(\d+)/)?.[1];
      this.keys = {
        values,
        expiresAt: Date.now() + Number(maxAge ?? 0) * 1000,
      };
      return values;
    } catch {
      throw unavailable();
    }
  }
}

function decode(part: string): unknown {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    throw invalidToken();
  }
}

function text(body: unknown, name: string) {
  const value = fieldOf(body, name);
  return typeof value === 'string' && value && !value.includes('\0')
    ? value
    : null;
}
