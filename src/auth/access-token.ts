import {
  createPrivateKey,
  createPublicKey,
  KeyObject,
  sign,
  verify,
} from 'node:crypto';
import { fieldOf } from '../platform/input/body.js';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export type AccessKind = 'staff' | 'buyer';

/** What the API trusts from a token: who and which session. The role is read fresh from the session (D-17). */
export interface AccessClaims {
  sub: string;
  sid: string;
  kind: AccessKind;
  iat: number;
  exp: number;
}

const b64url = (data: string | Buffer) =>
  Buffer.from(data).toString('base64url');

// The only header this API ever issues. Comparing it byte for byte rejects alg=none and any other algorithm.
const HEADER = b64url(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));

/** EdDSA (Ed25519) JWTs signed and checked with node:crypto. */
export class AccessTokens {
  private readonly publicKey: KeyObject;

  constructor(private readonly privateKey: KeyObject) {
    if (privateKey.asymmetricKeyType !== 'ed25519')
      throw new Error('JWT_PRIVATE_KEY must be an Ed25519 key');
    this.publicKey = createPublicKey(privateKey);
  }

  /** JWT_PRIVATE_KEY: base64 of the PKCS#8 DER key on one line (`openssl genpkey -algorithm ed25519 -outform DER | base64`). */
  static fromEnv(env: NodeJS.ProcessEnv = process.env): AccessTokens {
    const raw = env.JWT_PRIVATE_KEY;
    if (!raw) throw new Error('JWT_PRIVATE_KEY is required');
    let key: KeyObject;
    try {
      key = createPrivateKey({
        key: Buffer.from(raw, 'base64'),
        format: 'der',
        type: 'pkcs8',
      });
    } catch (error) {
      throw new Error('JWT_PRIVATE_KEY is not a base64 PKCS#8 DER key', {
        cause: error,
      });
    }
    return new AccessTokens(key);
  }

  issue(
    claims: Pick<AccessClaims, 'sub' | 'sid'> & { kind?: AccessKind },
    now = Date.now(),
  ): { token: string; expiresAt: Date } {
    const iat = Math.floor(now / 1000);
    const exp = iat + ACCESS_TOKEN_TTL_SECONDS;
    const kind = claims.kind ?? 'staff';
    const signingInput = `${HEADER}.${b64url(JSON.stringify({ ...claims, kind, iat, exp }))}`;
    const signature = sign(null, Buffer.from(signingInput), this.privateKey);
    return {
      token: `${signingInput}.${b64url(signature)}`,
      expiresAt: new Date(exp * 1000),
    };
  }

  /** The claims of a token this API signed and that has not expired; null otherwise. */
  verify(token: string, now = Date.now()): AccessClaims | null {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== HEADER) return null;
    const valid = verify(
      null,
      Buffer.from(`${parts[0]}.${parts[1]}`),
      this.publicKey,
      Buffer.from(parts[2], 'base64url'),
    );
    if (!valid) return null;
    let claims: unknown;
    try {
      claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    } catch {
      return null;
    }
    if (!isAccessClaims(claims) || claims.exp * 1000 <= now) return null;
    return { ...claims, kind: claims.kind === 'buyer' ? 'buyer' : 'staff' };
  }
}

function isAccessClaims(
  claims: unknown,
): claims is Omit<AccessClaims, 'kind'> & { kind?: AccessKind } {
  const kind = fieldOf(claims, 'kind');
  return (
    typeof fieldOf(claims, 'sub') === 'string' &&
    typeof fieldOf(claims, 'sid') === 'string' &&
    (kind === undefined || kind === 'staff' || kind === 'buyer') &&
    typeof fieldOf(claims, 'iat') === 'number' &&
    typeof fieldOf(claims, 'exp') === 'number'
  );
}
