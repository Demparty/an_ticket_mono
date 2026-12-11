import { corsOrigins, listenPort } from './app.setup.js';

describe('listenPort', () => {
  it('defaults to 4000 and accepts a valid port', () => {
    expect(listenPort({})).toBe(4000);
    expect(listenPort({ PORT: '8080' })).toBe(8080);
  });

  it.each(['0', '65536', 'abc', '80.5'])('refuses PORT=%s', (PORT) => {
    expect(() => listenPort({ PORT })).toThrow(/PORT must be a TCP port/);
  });
});

describe('corsOrigins', () => {
  it('allows the frontend dev servers when unset outside production', () => {
    expect(corsOrigins({})).toEqual([
      'http://localhost:3000',
      'http://localhost:5173',
    ]);
  });

  it('requires CORS_ORIGINS in production', () => {
    expect(() => corsOrigins({ NODE_ENV: 'production' })).toThrow(
      /required in production/,
    );
  });

  it('reads a comma-separated list of origins', () => {
    expect(
      corsOrigins({
        CORS_ORIGINS: 'https://ticket.example.mn, https://admin.example.mn',
      }),
    ).toEqual(['https://ticket.example.mn', 'https://admin.example.mn']);
  });

  it.each([
    'https://ticket.example.mn/',
    'ticket.example.mn',
    '*',
    'ftp://x.mn',
  ])('refuses %s', (CORS_ORIGINS) => {
    expect(() => corsOrigins({ CORS_ORIGINS })).toThrow(
      /bare http\(s\) origins/,
    );
  });
});
