import { generateKeyPairSync } from 'node:crypto';
import { AccessTokens, ACCESS_TOKEN_TTL_SECONDS } from './access-token.js';

const tokens = new AccessTokens(generateKeyPairSync('ed25519').privateKey);
const claims = { sub: 'staff-1', sid: 'session-1' };

describe('AccessTokens', () => {
  it('reads back the claims it signed until they expire', () => {
    const now = Date.UTC(2026, 11, 2);
    const { token, expiresAt } = tokens.issue(claims, now);
    expect(expiresAt.getTime()).toBe(now + ACCESS_TOKEN_TTL_SECONDS * 1000);
    expect(tokens.verify(token, now)).toMatchObject(claims);
    expect(tokens.verify(token, expiresAt.getTime())).toBeNull();
  });

  it('rejects a token with a changed payload', () => {
    const [header, , signature] = tokens.issue(claims).token.split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...claims, sub: 'admin', exp: 9e9, iat: 0 }),
    ).toString('base64url');
    expect(tokens.verify(`${header}.${forged}.${signature}`)).toBeNull();
  });

  it('rejects alg=none and tokens signed by another key', () => {
    const none = Buffer.from('{"alg":"none","typ":"JWT"}').toString(
      'base64url',
    );
    const [, payload] = tokens.issue(claims).token.split('.');
    expect(tokens.verify(`${none}.${payload}.`)).toBeNull();
    const other = new AccessTokens(generateKeyPairSync('ed25519').privateKey);
    expect(tokens.verify(other.issue(claims).token)).toBeNull();
  });

  it('refuses a key that is not Ed25519, and a missing or garbled env key', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    expect(() => new AccessTokens(rsa)).toThrow(/Ed25519/);
    expect(() => AccessTokens.fromEnv({})).toThrow(/required/);
    expect(() =>
      AccessTokens.fromEnv({ JWT_PRIVATE_KEY: 'bm90IGEga2V5' }),
    ).toThrow(/PKCS#8/);
  });
});
