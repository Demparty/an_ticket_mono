import { createHash } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import { seedAdmin } from '../src/seed.js';
import {
  bodyOf,
  createStaff,
  createTestApp,
  resetDatabase,
  signIn,
  signInBuyer,
  TEST_PASSWORD,
  type TestApp,
  type Tokens,
} from './app.js';

let app: TestApp;
let server: Server;
let prisma: PrismaService;

beforeAll(async () => {
  app = await createTestApp();
  server = app.getHttpServer();
  prisma = app.get(PrismaService);
});
beforeEach(() => resetDatabase(prisma));
afterAll(() => app.close());

const me = (token: string) =>
  request(server).get('/v1/me').set('Authorization', `Bearer ${token}`);
const refresh = (refreshToken: string) =>
  request(server).post('/v1/auth/refresh').send({ refreshToken });

describe('buyer google auth (D-45)', () => {
  it('signs buyer in with google id token and serves /auth/buyer/me', async () => {
    const res = await request(server).post('/v1/auth/buyer/google').send({
      idToken: 'test:{"sub":"g1","email":"Buyer@Example.mn","name":"Bat"}',
    });
    expect(res.status).toBe(200);
    const data = bodyOf<{
      data: { accessToken: string; buyer: { email: string } };
    }>(res).data;
    expect(data.buyer.email).toBe('buyer@example.mn');
    const meRes = await request(server)
      .get('/v1/auth/buyer/me')
      .set('Authorization', `Bearer ${data.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body).toMatchObject({
      data: { email: 'buyer@example.mn', name: 'Bat' },
    });
  });

  it('rejects buyer routes without buyer token', async () => {
    await request(server).get('/v1/auth/buyer/me').expect(401);
  });

  it('keys buyers by Google subject and keeps staff credentials separate', async () => {
    const staff = await createStaff(prisma, 'admin');
    const buyer = await signInBuyer(server, {
      sub: 'google-user',
      email: staff.email,
    });
    const changed = await signInBuyer(server, {
      sub: 'google-user',
      email: 'changed@example.mn',
    });
    const other = await signInBuyer(server, {
      sub: 'other-user',
      email: staff.email,
    });
    expect(changed.buyer.id).toBe(buyer.buyer.id);
    expect(other.buyer.id).not.toBe(buyer.buyer.id);
    expect((await me(buyer.accessToken).expect(401)).body).toMatchObject({
      code: 'unauthenticated',
    });
    const staffToken = (await signIn(server, staff.email)).accessToken;
    expect(
      (
        await request(server)
          .get('/v1/auth/buyer/me')
          .auth(staffToken, { type: 'bearer' })
          .expect(401)
      ).body,
    ).toMatchObject({ code: 'unauthenticated' });
  });

  const buyerRefresh = (refreshToken: string) =>
    request(server).post('/v1/auth/buyer/refresh').send({ refreshToken });

  it('rotates the refresh token once, preserving the 30-day cap, and revokes on reuse', async () => {
    const { accessToken, refreshToken, refreshTokenExpiresAt } =
      await signInBuyer(server);
    const session = await prisma.buyerSession.findFirstOrThrow();
    expect(Date.parse(refreshTokenExpiresAt)).toBe(
      session.absoluteExpiresAt.getTime(),
    );
    expect(
      session.absoluteExpiresAt.getTime() - session.createdAt.getTime(),
    ).toBeCloseTo(30 * 86400_000, -4);
    const replies = await Promise.all([
      buyerRefresh(refreshToken),
      buyerRefresh(refreshToken),
    ]);
    expect(replies.map((res) => res.status).sort()).toEqual([200, 401]);
    const success = replies.find((res) => res.status === 200);
    if (!success) throw new Error('Missing refresh success');
    expect(success.body).toMatchObject({ data: { refreshTokenExpiresAt } });
    expect(replies.find((res) => res.status === 401)?.body).toMatchObject({
      code: 'invalid_refresh_token',
    });
    await request(server)
      .get('/v1/auth/buyer/me')
      .auth(accessToken, { type: 'bearer' })
      .expect(401);
  });

  it('closes buyer sessions on logout or expiry', async () => {
    const buyer = await signInBuyer(server);
    await request(server)
      .post('/v1/auth/buyer/logout')
      .auth(buyer.accessToken, { type: 'bearer' })
      .expect(204);
    expect(
      (await buyerRefresh(buyer.refreshToken).expect(401)).body,
    ).toMatchObject({ code: 'invalid_refresh_token' });
    const next = await signInBuyer(server);
    await prisma.buyerSession.updateMany({
      data: { absoluteExpiresAt: new Date(Date.now() - 60_000) },
    });
    await request(server)
      .get('/v1/auth/buyer/me')
      .auth(next.accessToken, { type: 'bearer' })
      .expect(401);
    expect(
      (await buyerRefresh(next.refreshToken).expect(401)).body,
    ).toMatchObject({ code: 'invalid_refresh_token' });
  });
});

describe('sign-in (D-17)', () => {
  it('signs in with any letter case and serves /me with the token', async () => {
    await createStaff(prisma, 'admin');
    const res = await request(server)
      .post('/v1/auth/login')
      .send({ email: ' Admin@AN.test ', password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.header['cache-control']).toBe('no-store');
    const { data } = bodyOf<{
      data: Tokens & { accessTokenExpiresAt: string };
    }>(res);
    expect(
      Date.parse(data.accessTokenExpiresAt) - Date.now(),
    ).toBeLessThanOrEqual(15 * 60_000);
    const who = await me(data.accessToken);
    expect(who.status).toBe(200);
    expect(who.body).toMatchObject({
      data: { email: 'admin@an.test', role: 'admin', disabled: false },
    });
    expect(data.accessTokenExpiresAt).toMatch(/\+08:00$/);
    expect(bodyOf<{ data: { createdAt: string } }>(who).data.createdAt).toMatch(
      /\+08:00$/,
    );
    expect(JSON.stringify(who.body)).not.toContain('argon2');
  });

  it('answers wrong password, unknown email and disabled staff with the same 401', async () => {
    const staff = await createStaff(prisma, 'checker');
    const attempts = [
      { email: staff.email, password: 'wrong password!' },
      { email: 'nobody@an.test', password: TEST_PASSWORD },
    ];
    for (const body of attempts) {
      const res = await request(server).post('/v1/auth/login').send(body);
      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ code: 'invalid_credentials' });
    }
    await prisma.staff.update({
      where: { id: staff.id },
      data: { disabledAt: new Date() },
    });
    const disabled = await request(server)
      .post('/v1/auth/login')
      .send({ email: staff.email, password: TEST_PASSWORD });
    expect(disabled.body).toMatchObject({ code: 'invalid_credentials' });
  });

  const fail = (email: string) =>
    request(server)
      .post('/v1/auth/login')
      .send({ email, password: 'wrong password!' })
      .expect(401);

  it('allows a fifth try after 4 failures and pauses the email after 5, even for the right password', async () => {
    const staff = await createStaff(prisma, 'checker');
    for (let i = 0; i < 4; i++) await fail(staff.email);
    await signIn(server, staff.email); // success clears the count
    for (let i = 0; i < 5; i++) await fail(staff.email);
    const res = await request(server)
      .post('/v1/auth/login')
      .send({ email: staff.email, password: TEST_PASSWORD });
    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({ code: 'rate_limited' });
    expect(Number(res.header['retry-after'])).toBeGreaterThan(14 * 60);
    expect(await prisma.loginFailure.count()).toBe(5);
    expect(JSON.stringify(await prisma.loginFailure.findMany())).not.toContain(
      '@',
    );
  });

  it('pauses for 15 minutes from the fifth failure, not from the first', async () => {
    const staff = await createStaff(prisma, 'checker');
    const minutesAgo = [14, 13, 12, 11];
    await prisma.loginFailure.createMany({
      data: minutesAgo.map((m) => ({
        emailKey: createHash('sha256').update(staff.email).digest('hex'),
        ipKey: 'f'.repeat(64),
        failedAt: new Date(Date.now() - m * 60_000),
      })),
    });
    await fail(staff.email);
    const res = await request(server)
      .post('/v1/auth/login')
      .send({ email: staff.email, password: TEST_PASSWORD });
    expect(res.status).toBe(429);
    expect(Number(res.header['retry-after'])).toBeGreaterThan(14 * 60);
  });

  it('pauses an address after 20 failures across emails, whatever email it tries next (D-42)', async () => {
    for (let i = 0; i < 20; i++) await fail(`guess${String(i)}@an.test`);
    const staff = await createStaff(prisma, 'admin');
    const res = await request(server)
      .post('/v1/auth/login')
      .send({ email: staff.email, password: TEST_PASSWORD });
    expect(res.status).toBe(429);
    expect(Number(res.header['retry-after'])).toBeGreaterThan(14 * 60);
    expect(
      (await prisma.loginFailure.findMany()).every((row) =>
        /^[0-9a-f]{64}$/.test(row.ipKey),
      ),
    ).toBe(true);
  });

  it('answers a malformed email like any wrong one', async () => {
    const res = await request(server)
      .post('/v1/auth/login')
      .send({ email: 'not-an-email', password: TEST_PASSWORD });
    expect(res.status).toBe(401);
  });

  it('names the field at fault in a malformed sign-in', async () => {
    const res = await request(server)
      .post('/v1/auth/login')
      .send({ email: 'x@y' });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      errors: [{ field: 'password', code: 'required' }],
    });
  });
});

describe('sessions', () => {
  it('rotates refresh tokens and ends the session when a used one comes back', async () => {
    await createStaff(prisma, 'admin');
    const first = await signIn(server, 'admin@an.test');
    const second = await refresh(first.refreshToken);
    expect(second.status).toBe(200);
    const pair = bodyOf<{ data: Tokens }>(second).data;
    expect(pair.refreshToken).not.toBe(first.refreshToken);

    const replay = await refresh(first.refreshToken);
    expect(replay.status).toBe(401);
    expect(replay.body).toMatchObject({ code: 'invalid_refresh_token' });
    // The leak ends the whole session: the newer pair is dead too.
    expect((await refresh(pair.refreshToken)).status).toBe(401);
    expect((await me(pair.accessToken)).status).toBe(401);
  });

  it('drops a session’s expired refresh tokens when it refreshes, keeping the rest', async () => {
    await createStaff(prisma, 'admin');
    const first = await signIn(server, 'admin@an.test');
    const second = bodyOf<{ data: Tokens }>(
      await refresh(first.refreshToken).expect(200),
    ).data;
    await prisma.refreshToken.updateMany({
      where: { usedAt: { not: null } },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await refresh(second.refreshToken).expect(200);
    const rows = await prisma.refreshToken.findMany();
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.expiresAt > new Date())).toBe(true);
  });

  it('refuses an unknown refresh token', async () => {
    expect((await refresh('not-a-token')).status).toBe(401);
  });

  it('logout ends the session at once', async () => {
    await createStaff(prisma, 'checker');
    const tokens = await signIn(server, 'checker@an.test');
    await request(server)
      .post('/v1/auth/logout')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect(204);
    expect((await me(tokens.accessToken)).status).toBe(401);
    expect((await refresh(tokens.refreshToken)).status).toBe(401);
  });

  it('drops dead sessions at the next sign-in and keeps live ones', async () => {
    const staff = await createStaff(prisma, 'checker');
    const ended = await signIn(server, 'checker@an.test');
    await request(server)
      .post('/v1/auth/logout')
      .set('Authorization', `Bearer ${ended.accessToken}`)
      .expect(204);
    // This sign-in already drops the logged-out session.
    const live = await signIn(server, 'checker@an.test');
    const sessions = () =>
      prisma.staffSession.count({ where: { staffId: staff.id } });
    expect(await sessions()).toBe(1);
    const dead = await prisma.staffSession.create({
      data: {
        staffId: staff.id,
        absoluteExpiresAt: new Date(Date.now() - 1000),
      },
    });

    const next = await signIn(server, 'checker@an.test');
    expect(
      await prisma.staffSession.findUnique({ where: { id: dead.id } }),
    ).toBeNull();
    expect(await sessions()).toBe(2);
    expect((await me(live.accessToken)).status).toBe(200);
    expect((await refresh(ended.refreshToken)).status).toBe(401);
    expect((await me(next.accessToken)).status).toBe(200);
  });

  it('refuses requests without a valid bearer token', async () => {
    for (const header of [undefined, 'Bearer nonsense', 'Basic abc']) {
      const req = request(server).get('/v1/me');
      const res = header ? await req.set('Authorization', header) : await req;
      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ code: 'unauthenticated' });
    }
  });
});

describe('password change', () => {
  const change = (token: string, body: object) =>
    request(server)
      .post('/v1/auth/password/change')
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  it('keeps this session, ends the others, and takes the new password', async () => {
    await createStaff(prisma, 'checker');
    const here = await signIn(server, 'checker@an.test');
    const elsewhere = await signIn(server, 'checker@an.test');
    await change(here.accessToken, {
      currentPassword: TEST_PASSWORD,
      newPassword: 'a brand new password',
    }).expect(204);
    expect((await me(here.accessToken)).status).toBe(200);
    expect((await me(elsewhere.accessToken)).status).toBe(401);
    await signIn(server, 'checker@an.test', 'a brand new password');
  });

  it.each([
    [
      {
        currentPassword: 'wrong password!',
        newPassword: 'a brand new password',
      },
      'currentPassword',
      'incorrect',
    ],
    [
      { currentPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD },
      'newPassword',
      'unchanged',
    ],
    [
      { currentPassword: TEST_PASSWORD, newPassword: '123456789' },
      'newPassword',
      'too_short',
    ],
  ])('refuses %j', async (body, field, code) => {
    await createStaff(prisma, 'checker');
    const { accessToken } = await signIn(server, 'checker@an.test');
    const res = await change(accessToken, body);
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ errors: [{ field, code }] });
  });
});

describe('seed (D-17)', () => {
  const env = {
    SEED_ADMIN_EMAIL: 'Boss@AN.test',
    SEED_ADMIN_PASSWORD: 'first admin password',
  };

  it('creates the first admin once and never resets it', async () => {
    expect(await seedAdmin(prisma, env)).toBe('created');
    expect(
      await seedAdmin(prisma, {
        ...env,
        SEED_ADMIN_PASSWORD: 'another password!!',
      }),
    ).toBe('exists');
    await signIn(server, 'boss@an.test', 'first admin password');
  });

  it('refuses a missing or short password', async () => {
    await expect(
      seedAdmin(prisma, { SEED_ADMIN_EMAIL: 'a@b' }),
    ).rejects.toThrow(/required/);
    await expect(
      seedAdmin(prisma, { ...env, SEED_ADMIN_PASSWORD: 'short' }),
    ).rejects.toThrow(/at least 10/);
  });
});
