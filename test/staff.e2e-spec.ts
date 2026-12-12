import type { Server } from 'node:http';
import request from 'supertest';
import { StaffService } from '../src/auth/services/staff.service.js';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import {
  createStaff,
  createTestApp,
  resetDatabase,
  signIn,
  type TestApp,
} from './app.js';

let app: TestApp;
let server: Server;
let prisma: PrismaService;
let admin: { id: string; token: string };

beforeAll(async () => {
  app = await createTestApp();
  server = app.getHttpServer();
  prisma = app.get(PrismaService);
});
beforeEach(async () => {
  await resetDatabase(prisma);
  const staff = await createStaff(prisma, 'admin');
  admin = {
    id: staff.id,
    token: (await signIn(server, staff.email)).accessToken,
  };
});
afterAll(() => app.close());

const as = (token: string) => {
  const call = (method: 'get' | 'post' | 'patch' | 'put') => (path: string) =>
    request(server)[method](path).set('Authorization', `Bearer ${token}`);
  return {
    get: call('get'),
    post: call('post'),
    patch: call('patch'),
    put: call('put'),
  };
};

const newChecker = {
  email: ' New.Checker@AN.test',
  name: 'Шинэ шалгагч',
  role: 'checker',
  password: 'temporary password',
};

describe('staff accounts (D-17)', () => {
  it('creates staff with a lower-cased email and lists them by name', async () => {
    const res = await as(admin.token).post('/v1/staff').send(newChecker);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      data: { email: 'new.checker@an.test', role: 'checker', disabled: false },
    });
    expect(res.body).not.toHaveProperty('data.passwordHash');
    await signIn(server, 'new.checker@an.test', 'temporary password');

    const list = await as(admin.token).get('/v1/staff');
    expect(list.body).toMatchObject({
      data: [{ name: 'Админ' }, { name: 'Шинэ шалгагч' }],
    });
  });

  it('refuses a second account on the same email, whatever the case', async () => {
    await as(admin.token).post('/v1/staff').send(newChecker).expect(201);
    // 10 characters is the shortest password allowed.
    await as(admin.token)
      .post('/v1/staff')
      .send({ ...newChecker, email: 'ten@an.test', password: '1234567890' })
      .expect(201);
    const res = await as(admin.token)
      .post('/v1/staff')
      .send({ ...newChecker, email: 'NEW.CHECKER@an.test' });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      code: 'duplicate',
      errors: [{ field: 'email', code: 'duplicate' }],
    });
  });

  it.each([
    [{ ...newChecker, role: 'owner' }, 'role', 'unknown_value'],
    [{ ...newChecker, email: 'no-at-sign' }, 'email', 'invalid_format'],
    [{ ...newChecker, password: '123456789' }, 'password', 'too_short'],
    [{ ...newChecker, name: 'н'.repeat(201) }, 'name', 'too_long'],
    [{ ...newChecker, name: '' }, 'name', 'required'],
  ])('refuses %j', async (body, field, code) => {
    const res = await as(admin.token).post('/v1/staff').send(body);
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ errors: [{ field, code }] });
  });

  it('disabling ends the staff member’s sessions and sign-ins; enabling restores sign-in', async () => {
    const checker = await createStaff(prisma, 'checker');
    const tokens = await signIn(server, checker.email);
    const res = await as(admin.token)
      .patch(`/v1/staff/${checker.id}`)
      .send({ disabled: true });
    expect(res.body).toMatchObject({ data: { disabled: true } });
    await as(tokens.accessToken).get('/v1/me').expect(401);
    await request(server)
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
    await request(server)
      .post('/v1/auth/login')
      .send({ email: checker.email, password: 'x' })
      .expect(401);

    await as(admin.token)
      .patch(`/v1/staff/${checker.id}`)
      .send({ disabled: false })
      .expect(200);
    await signIn(server, checker.email);
  });

  it.each(['canonical', 'upper'] as const)(
    'refuses self-disable or demotion with a %s UUID',
    async (spelling) => {
      const id = spelling === 'upper' ? admin.id.toUpperCase() : admin.id;
      for (const body of [{ disabled: true }, { role: 'checker' }]) {
        const res = await as(admin.token).patch(`/v1/staff/${id}`).send(body);
        expect(res.status).toBe(409);
        expect(res.body).toMatchObject({ code: 'own_account' });
      }
      await as(admin.token)
        .patch(`/v1/staff/${admin.id}`)
        .send({ name: 'Ахлах' })
        .expect(200);
    },
  );

  it('keeps one active admin when two admins demote each other at once', async () => {
    const other = await createStaff(prisma, 'admin', 'second.admin@an.test');
    const otherToken = (await signIn(server, other.email)).accessToken;
    const results = await Promise.all([
      as(admin.token).patch(`/v1/staff/${other.id}`).send({ role: 'checker' }),
      as(otherToken).patch(`/v1/staff/${admin.id}`).send({ disabled: true }),
    ]);
    // The loser is either already demoted at the guard (403) or stopped by the admin lock (409).
    const [first, second] = results.map((r) => r.status).sort();
    expect(first).toBe(200);
    expect([403, 409]).toContain(second);
    expect(
      await prisma.staff.count({ where: { role: 'admin', disabledAt: null } }),
    ).toBe(1);
  });

  it.each(['canonical', 'upper'] as const)(
    'preserves the last active admin with a %s UUID',
    async (spelling) => {
      // The race's losing side made certain: its actor was disabled after passing the guard.
      const actor = await createStaff(prisma, 'admin', 'gone.admin@an.test');
      await prisma.staff.update({
        where: { id: actor.id },
        data: { disabledAt: new Date() },
      });
      await expect(
        app
          .get(StaffService)
          .update(
            actor.id,
            spelling === 'upper' ? admin.id.toUpperCase() : admin.id,
            { role: 'checker' },
          ),
      ).rejects.toMatchObject({ status: 409, code: 'last_admin' });
      expect(
        await prisma.staff.count({
          where: { role: 'admin', disabledAt: null },
        }),
      ).toBe(1);
    },
  );

  it('answers 404 for an unknown or malformed id and 422 for an empty patch', async () => {
    await as(admin.token)
      .patch('/v1/staff/0190a000-0000-7000-8000-000000000000')
      .send({ name: 'x' })
      .expect(404);
    await as(admin.token)
      .patch('/v1/staff/not-a-uuid')
      .send({ name: 'x' })
      .expect(404);
    await as(admin.token).patch(`/v1/staff/${admin.id}`).send({}).expect(422);
  });

  it('a new password from an admin ends the staff member’s sessions', async () => {
    const checker = await createStaff(prisma, 'checker');
    const tokens = await signIn(server, checker.email);
    await as(admin.token)
      .put(`/v1/staff/${checker.id}/password`)
      .send({ password: 'reset password 123' })
      .expect(204);
    await as(tokens.accessToken).get('/v1/me').expect(401);
    await signIn(server, checker.email, 'reset password 123');
  });

  it('keeps every staff route from checkers', async () => {
    const checker = await createStaff(prisma, 'checker');
    const { accessToken } = await signIn(server, checker.email);
    const calls = [
      as(accessToken).get('/v1/staff'),
      as(accessToken).post('/v1/staff').send(newChecker),
      as(accessToken).patch(`/v1/staff/${checker.id}`).send({ role: 'admin' }),
      as(accessToken)
        .put(`/v1/staff/${checker.id}/password`)
        .send({ password: 'whatever 12345' }),
    ];
    for (const call of calls) {
      const res = await call;
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ code: 'forbidden' });
    }
  });
});
