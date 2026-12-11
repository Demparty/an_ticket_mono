import type { Server } from 'node:http';
import request from 'supertest';
import { createTestApp, type TestApp } from './app.js';
import { TEST_ORIGIN } from './env.js';

let app: TestApp;
let server: Server;

beforeAll(async () => {
  app = await createTestApp();
  server = app.getHttpServer();
});

afterAll(() => app.close());

describe('platform', () => {
  it('GET /v1/health answers ok with a request id and security headers', async () => {
    const res = await request(server).get('/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: 'ok' } });
    expect(res.header['x-request-id']).toBeTruthy();
    expect(res.header['strict-transport-security']).toBe(
      'max-age=31536000; includeSubDomains',
    );
    expect(res.header['cache-control']).toBe('no-store');
  });

  it('GET /v1/version names the package version', async () => {
    const res = await request(server).get('/v1/version');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ data: { version: '0.1.0' } });
  });

  it('keeps a well-formed caller request id and replaces anything else', async () => {
    const kept = await request(server)
      .get('/v1/health')
      .set('X-Request-Id', 'front-123');
    expect(kept.header['x-request-id']).toBe('front-123');
    const replaced = await request(server)
      .get('/v1/health')
      .set('X-Request-Id', 'bad id with spaces');
    // A fresh UUID; its hex digits can spell "bad", so the shape is checked, not the text.
    expect(replaced.header['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('answers an unknown route with a Mongolian problem body', async () => {
    const res = await request(server).get('/v1/nope');
    expect(res.status).toBe(404);
    expect(res.header['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({
      code: 'not_found',
      title: 'Олдсонгүй',
      requestId: res.header['x-request-id'],
    });
  });

  it('lets the configured frontend origin read responses and the request id', async () => {
    const res = await request(server)
      .get('/v1/health')
      .set('Origin', TEST_ORIGIN);
    expect(res.header['access-control-allow-origin']).toBe(TEST_ORIGIN);
    expect(res.header['access-control-expose-headers']).toMatch(/X-Request-Id/);
  });

  it('gives any other origin no CORS permission', async () => {
    const res = await request(server)
      .get('/v1/health')
      .set('Origin', 'https://evil.example');
    expect(res.header['access-control-allow-origin']).toBeUndefined();
  });
});
