import type { Server } from 'node:http';
import request from 'supertest';
import { loadApiSpec } from '../src/docs/api-docs.js';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import { fieldOf } from '../src/platform/input/body.js';
import {
  createStaff,
  createTestApp,
  resetDatabase,
  signIn,
  signInBuyer,
  type TestApp,
} from './app.js';

/**
 * Every operation in openapi.yaml: x-permission decides who passes the guard (D-13, D-45).
 */
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const operations = Object.entries(loadApiSpec().paths).flatMap(([path, item]) =>
  METHODS.flatMap((method) => {
    const operation: unknown = fieldOf(item, method);
    if (!operation) return [];
    const permission = fieldOf(operation, 'x-permission');
    const roles = Array.isArray(permission) ? permission.map(String) : null;
    return [{ path, method, roles }];
  }),
);

let app: TestApp;
let server: Server;
let prisma: PrismaService;

beforeAll(async () => {
  app = await createTestApp();
  server = app.getHttpServer();
  prisma = app.get(PrismaService);
});
afterAll(() => app.close());

describe('authorization matrix (x-permission)', () => {
  it('covers every operation of the contract', () => {
    expect(operations.length).toBeGreaterThanOrEqual(20);
  });

  it.each(operations)('$method $path', async ({ path, method, roles }) => {
    await resetDatabase(prisma);
    const admin = await createStaff(prisma, 'admin');
    const checker = await createStaff(prisma, 'checker');
    const event = await prisma.event.create({
      data: {
        name: 'Шинэ жил',
        location: 'Төв',
        capacity: 10,
        buyerLimit: 5,
        startsAt: new Date('2026-12-31T12:00:00Z'),
        salesOpenAt: new Date('2026-12-01T00:00:00Z'),
        salesCloseAt: new Date('2026-12-30T00:00:00Z'),
        assignments: { create: { staffId: checker.id } },
      },
    });
    const url = `/v1${path
      .replace('{eventId}', event.id)
      .replace('{staffId}', checker.id)}`;
    const call = async (accessToken?: string) => {
      const req = request(server)[method](url);
      if (!accessToken) return (await req).status;
      return (await req.set('Authorization', `Bearer ${accessToken}`)).status;
    };

    if (roles === null) {
      // Public: the guard lets anyone through. The route may still refuse on its own (the callback's signature).
      const res = await request(server)[method](url);
      const code = fieldOf(res.body, 'code');
      expect(['unauthenticated', 'forbidden']).not.toContain(code);
      if (code !== 'invalid_signature')
        expect([401, 403]).not.toContain(res.status);
      return;
    }
    expect(await call()).toBe(401);
    const buyer = await signInBuyer(server);
    const buyerStatus = await call(buyer.accessToken);
    if (roles.includes('buyer')) expect([401, 403]).not.toContain(buyerStatus);
    else expect(buyerStatus).toBe(401);
    for (const staff of [checker, admin]) {
      const status = await call(
        (await signIn(server, staff.email)).accessToken,
      );
      if (roles.includes(staff.role)) expect([401, 403]).not.toContain(status);
      else if (roles.includes('buyer')) expect(status).toBe(401);
      else expect(status).toBe(403);
    }
  });
});
