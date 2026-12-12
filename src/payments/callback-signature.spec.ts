import { describe, expect, it } from 'vitest';
import { CallbackSignature, signCallback } from './callback-signature.js';

const url =
  '/v1/payments/verify-mn/callback?order=o1&invoiceId=inv_1&paidAt=2026-12-11T10%3A00%3A00%2B08%3A00';
const now = new Date('2026-12-11T02:00:00Z');
const t = String(now.getTime() / 1000);
const header = (secret: string, at = t, signed = url) =>
  `t=${at},s=${signCallback(secret, at, signed).toString('hex')}`;

describe('CallbackSignature', () => {
  const check = new CallbackSignature(['old', 'new']);

  it('accepts either secret during a rotation, over the URL as received', () => {
    expect(check.isValid(header('new'), url, now)).toBe(true);
    expect(check.isValid(header('old'), url, now)).toBe(true);
  });

  it('refuses another secret, a changed or decoded URL, and junk', () => {
    expect(check.isValid(header('other'), url, now)).toBe(false);
    expect(check.isValid(header('new'), url.replace('o1', 'o2'), now)).toBe(
      false,
    );
    expect(
      check.isValid(header('new', t, decodeURIComponent(url)), url, now),
    ).toBe(false);
    expect(check.isValid(undefined, url, now)).toBe(false);
    expect(check.isValid('t=1,s=zz', url, now)).toBe(false);
  });

  it('accepts 5 minutes of clock difference and not a second more', () => {
    const at = (seconds: number) => String(Number(t) + seconds);
    expect(check.isValid(header('new', at(-300)), url, now)).toBe(true);
    expect(check.isValid(header('new', at(300)), url, now)).toBe(true);
    expect(check.isValid(header('new', at(-301)), url, now)).toBe(false);
    expect(check.isValid(header('new', at(301)), url, now)).toBe(false);
  });

  it('refuses everything without a secret, which production requires', () => {
    expect(new CallbackSignature([]).isValid(header(''), url, now)).toBe(false);
    expect(() => CallbackSignature.fromEnv({ NODE_ENV: 'production' })).toThrow(
      'VERIFY_WEBHOOK_SECRET',
    );
    expect(() =>
      CallbackSignature.fromEnv({
        NODE_ENV: 'production',
        VERIFY_WEBHOOK_SECRET: 'short-secret',
      }),
    ).toThrow('VERIFY_WEBHOOK_SECRET');
    expect(
      CallbackSignature.fromEnv({
        NODE_ENV: 'production',
        VERIFY_WEBHOOK_SECRET: ` ${'a'.repeat(32)} , ${'b'.repeat(32)} `,
      }).isValid(header('b'.repeat(32)), url, now),
    ).toBe(true);
    expect(
      CallbackSignature.fromEnv({ VERIFY_WEBHOOK_SECRET: ' a , b ' }).isValid(
        header('b'),
        url,
        now,
      ),
    ).toBe(true);
  });
});
