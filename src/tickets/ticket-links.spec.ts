import { describe, expect, it } from 'vitest';
import { TicketLinks } from './ticket-links.js';

const id = '0193b2c4-1a2b-7c3d-8e4f-5a6b7c8d9e0f';
const links = new TicketLinks(
  Buffer.from('a'.repeat(32)),
  'https://ticket.example.mn',
);

describe('TicketLinks', () => {
  it('turns a ticket id into a 44-character token and back', () => {
    const token = links.token(id);
    expect(token).toMatch(/^[\w-]{44}$/);
    expect(links.ticketIdOf(token)).toBe(id);
    expect(links.qrText(id)).toBe(`https://ticket.example.mn/t/${token}`);
  });

  it('refuses a token from another secret, a changed character, or another length', () => {
    const token = links.token(id);
    const other = new TicketLinks(Buffer.from('b'.repeat(32)), 'https://x');
    expect(links.ticketIdOf(other.token(id))).toBeNull();
    const flipped =
      token.slice(0, 30) + (token[30] === 'A' ? 'B' : 'A') + token.slice(31);
    expect(links.ticketIdOf(flipped)).toBeNull();
    expect(links.ticketIdOf(token.slice(1))).toBeNull();
    expect(links.ticketIdOf(`${token}A`)).toBeNull();
  });

  it('reads a gate scan as a ticket page URL on any host, or as a bare token', () => {
    const token = links.token(id);
    for (const code of [
      token,
      `https://ticket.example.mn/t/${token}`,
      `http://ticket.example.mn/t/${token}/`,
      `https://old.example.mn/t/${token}?utm=x`,
    ])
      expect(links.ticketIdOfScan(code)).toBe(id);
    for (const code of [
      `https://ticket.example.mn/t/${token}x`,
      `${token}/`,
      '',
      '/t/',
    ])
      expect(links.ticketIdOfScan(code)).toBeNull();
  });

  it('needs a long secret and an https address in production', () => {
    expect(() => TicketLinks.fromEnv({ NODE_ENV: 'production' })).toThrow(
      'TICKET_TOKEN_SECRET',
    );
    expect(() => TicketLinks.fromEnv({ TICKET_TOKEN_SECRET: 'short' })).toThrow(
      '32',
    );
    expect(() =>
      TicketLinks.fromEnv({
        NODE_ENV: 'production',
        TICKET_TOKEN_SECRET: 'x'.repeat(32),
        PUBLIC_WEB_URL: 'http://ticket.example.mn',
      }),
    ).toThrow('https');
    for (const bad of [
      'https://a@evil.mn',
      'https://t.mn/app',
      'https://t.mn?q=',
      'javascript:x',
    ])
      expect(() =>
        TicketLinks.fromEnv({
          TICKET_TOKEN_SECRET: 'x'.repeat(32),
          PUBLIC_WEB_URL: bad,
        }),
      ).toThrow('bare http(s) origin');
    expect(
      TicketLinks.fromEnv({
        TICKET_TOKEN_SECRET: 'x'.repeat(32),
        PUBLIC_WEB_URL: 'https://t.mn/',
      }).qrText(id),
    ).toMatch(/^https:\/\/t\.mn\/t\//);
  });
});
