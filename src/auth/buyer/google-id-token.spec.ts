import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { GoogleIdTokenVerifier } from './google-id-token.js';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const jwk = {
  ...publicKey.export({ format: 'jwk' }),
  kid: 'key-1',
  alg: 'RS256',
};
const encode = (object: object) =>
  Buffer.from(JSON.stringify(object)).toString('base64url');

function token(claims: object = {}, header: object = {}) {
  const input = `${encode({ alg: 'RS256', kid: jwk.kid, ...header })}.${encode({
    aud: 'client-1',
    iss: 'https://accounts.google.com',
    exp: Math.floor(Date.now() / 1000) + 3600,
    sub: 'sub-1',
    email: 'Buyer@Example.com',
    email_verified: true,
    ...claims,
  })}`;
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
}

function setup() {
  const request = vi
    .fn<typeof fetch>()
    .mockImplementation(() =>
      Promise.resolve(
        Response.json(
          { keys: [jwk] },
          { headers: { 'Cache-Control': 'public, max-age=600' } },
        ),
      ),
    );
  return {
    request,
    verifier: new GoogleIdTokenVerifier(['client-1'], request),
  };
}

describe('Google ID tokens', () => {
  it('verifies the signature using cached Google keys without sending the token', async () => {
    const { request, verifier } = setup();
    const profile = await verifier.verify(token());
    expect(profile).toMatchObject({
      sub: 'sub-1',
      email: 'buyer@example.com',
      emailVerified: true,
    });
    await verifier.verify(token());
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe(
      'https://www.googleapis.com/oauth2/v3/certs',
    );
  });

  it.each([{ aud: 'other' }, { iss: 'other' }, { exp: 1 }, { sub: '' }])(
    'rejects signed tokens with invalid claims: %j',
    async (claims) => {
      const { verifier } = setup();
      await expect(verifier.verify(token(claims))).rejects.toMatchObject({
        status: 401,
      });
    },
  );

  it('rejects tampered, unsupported, and unknown-key tokens', async () => {
    const { verifier } = setup();
    const [header, , signature] = token().split('.');
    const [, otherPayload] = token({ sub: 'someone-else' }).split('.');
    for (const invalid of [
      `${header}.${otherPayload}.${signature}`,
      token({}, { alg: 'none' }),
      token({}, { kid: 'unknown' }),
    ]) {
      await expect(verifier.verify(invalid)).rejects.toMatchObject({
        status: 401,
      });
    }
  });

  it('fails closed without Google configuration', async () => {
    await expect(
      GoogleIdTokenVerifier.fromEnv({}).verify('test:{}'),
    ).rejects.toMatchObject({ status: 502 });
  });
});
