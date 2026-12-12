import type { Server } from 'node:http';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import {
  bodyOf,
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
let checker: { id: string; token: string };

beforeAll(async () => {
  app = await createTestApp();
  server = app.getHttpServer();
  prisma = app.get(PrismaService);
});
beforeEach(async () => {
  await resetDatabase(prisma);
  const a = await createStaff(prisma, 'admin');
  const c = await createStaff(prisma, 'checker');
  admin = { id: a.id, token: (await signIn(server, a.email)).accessToken };
  checker = { id: c.id, token: (await signIn(server, c.email)).accessToken };
});
afterAll(() => app.close());

const as = (token: string) => {
  const call =
    (method: 'get' | 'post' | 'patch' | 'put' | 'delete') => (path: string) =>
      request(server)[method](path).set('Authorization', `Bearer ${token}`);
  return {
    get: call('get'),
    post: call('post'),
    patch: call('patch'),
    put: call('put'),
    delete: call('delete'),
  };
};

const newYear = {
  name: 'Шинэ жил 2027',
  startsAt: '2026-12-31T20:00:00+08:00',
  location: 'Төв цэнгэлдэх',
  capacity: 100,
  salesOpenAt: '2026-12-01T09:00:00+08:00',
  salesCloseAt: '2026-12-31T18:00:00+08:00',
};

interface EventBody {
  id: string;
  buyerLimit: number;
  startsAt: string;
}

async function createEvent(body: object = newYear) {
  const res = await as(admin.token).post('/v1/events').send(body).expect(201);
  return bodyOf<{ data: EventBody }>(res).data;
}

describe('EVENT settings', () => {
  it('creates an EVENT with D-06/D-07 defaults and answers in Ulaanbaatar time', async () => {
    const res = await as(admin.token)
      .post('/v1/events')
      .send({ ...newYear, startsAt: '2026-12-31T12:00:00Z' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      data: {
        name: 'Шинэ жил 2027',
        startsAt: '2026-12-31T20:00:00.000+08:00',
        salesOpenAt: '2026-12-01T09:00:00.000+08:00',
        buyerLimit: 20,
        price: 100_000,
      },
    });
  });

  it('refuses a capacity under the default limit unless a limit is given', async () => {
    const res = await as(admin.token)
      .post('/v1/events')
      .send({ ...newYear, capacity: 5 });
    expect(res.body).toMatchObject({
      errors: [{ field: 'capacity', code: 'out_of_range' }],
    });
    const event = await createEvent({ ...newYear, capacity: 5, buyerLimit: 5 });
    expect(event.buyerLimit).toBe(5);
  });

  it.each([
    [{ salesCloseAt: newYear.salesOpenAt }, 'salesCloseAt', 'must_be_after'],
    [
      { salesCloseAt: '2026-12-31T20:00:01+08:00' },
      'salesCloseAt',
      'must_not_be_after',
    ],
    [{ buyerLimit: 101 }, 'buyerLimit', 'out_of_range'],
    [{ buyerLimit: 0 }, 'buyerLimit', 'out_of_range'],
    [{ price: 0 }, 'price', 'out_of_range'],
    [{ capacity: 1.5 }, 'capacity', 'integer_expected'],
    [{ buyerLimit: 2.5 }, 'buyerLimit', 'integer_expected'],
    [{ price: 2_147_483_648 }, 'price', 'out_of_range'],
    [{ startsAt: '2026-02-30T20:00:00+08:00' }, 'startsAt', 'date_expected'],
    [{ startsAt: '2026-12-31T20:00:00' }, 'startsAt', 'date_expected'],
    [{ name: '   ' }, 'name', 'required'],
  ])('refuses %j', async (change, field, code) => {
    const res = await as(admin.token)
      .post('/v1/events')
      .send({ ...newYear, ...change });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ errors: [{ field, code }] });
  });

  it('accepts sales that close exactly when the EVENT starts, and a limit equal to capacity', async () => {
    await createEvent({
      ...newYear,
      salesCloseAt: newYear.startsAt,
      buyerLimit: 100,
    });
  });

  it('checks a patch against the values it keeps', async () => {
    const event = await createEvent();
    const tooSmall = await as(admin.token)
      .patch(`/v1/events/${event.id}`)
      .send({ capacity: 19 });
    expect(tooSmall.body).toMatchObject({
      errors: [{ field: 'capacity', code: 'out_of_range' }],
    });
    const early = await as(admin.token)
      .patch(`/v1/events/${event.id}`)
      .send({ startsAt: '2026-12-31T17:00:00+08:00' });
    expect(early.body).toMatchObject({
      errors: [
        {
          field: 'salesCloseAt',
          code: 'must_not_be_after',
          message: 'EVENT эхлэх цаг өнгөрсний дараа байж болохгүй',
        },
      ],
    });
    const ok = await as(admin.token)
      .patch(`/v1/events/${event.id}`)
      .send({ capacity: 20, price: 120_000 });
    expect(ok.body).toMatchObject({
      data: { capacity: 20, price: 120_000, buyerLimit: 20 },
    });
    await as(admin.token).patch(`/v1/events/${event.id}`).send({}).expect(422);
  });

  it('the database refuses a sales window that closes after the start (D-18)', async () => {
    await expect(
      prisma.event.create({
        data: {
          ...newYear,
          startsAt: new Date('2026-12-31T12:00:00Z'),
          salesOpenAt: new Date('2026-12-01T00:00:00Z'),
          salesCloseAt: new Date('2026-12-31T12:00:01Z'),
        },
      }),
    ).rejects.toThrow(/event_sales_before_start/);
  });

  it('preserves paid and held seats when updating capacity with a valid UUID spelling', async () => {
    const event = await createEvent({ ...newYear, buyerLimit: 5 });
    const now = Date.now();
    for (const status of ['paid', 'reserved'] as const) {
      await prisma.order.create({
        data: {
          eventId: event.id,
          status,
          soldAt: status === 'paid' ? new Date(now - 1000) : null,
          expiresAt: new Date(now + 60_000),
          firstName: 'Демо',
          lastName: 'Нөөц',
          email: 'seats@example.test',
          phone: '99112233',
          quantity: 5,
          unitPrice: 100_000,
          amount: 500_000,
          tokenHash: randomBytes(32).toString('hex'),
          ipKey: randomBytes(32).toString('hex'),
        },
      });
    }
    const path = `/v1/events/${event.id.toUpperCase()}`;
    const res = await as(admin.token)
      .patch(path)
      .send({ capacity: 9 })
      .expect(422);
    expect(res.body).toMatchObject({
      errors: [
        { field: 'capacity', code: 'out_of_range', params: { min: 10 } },
      ],
    });
    expect(
      await prisma.event.findUnique({ where: { id: event.id } }),
    ).toMatchObject({ capacity: 100 });
    await as(admin.token).patch(path).send({ capacity: 10 }).expect(200);
  });
});

describe('buyer limit history (§8.8)', () => {
  it('records who changed the limit, when, from and to, newest first', async () => {
    const event = await createEvent();
    const path = `/v1/events/${event.id}`;
    await as(admin.token).patch(path).send({ buyerLimit: 10 }).expect(200);
    await as(admin.token).patch(path).send({ buyerLimit: 10 }).expect(200); // unchanged: no row
    await as(admin.token).patch(path).send({ buyerLimit: 30 }).expect(200);
    await as(admin.token).patch(path).send({ price: 1 }).expect(200);
    const res = await as(admin.token).get(`${path}/buyer-limit-changes`);
    expect(res.body).toMatchObject({
      data: [
        {
          oldLimit: 10,
          newLimit: 30,
          changedBy: { id: admin.id, name: 'Админ' },
        },
        { oldLimit: 20, newLimit: 10 },
      ],
    });
    expect(bodyOf<{ data: unknown[] }>(res).data).toHaveLength(2);
  });

  it('keeps the count and the limit consistent under concurrent changes', async () => {
    const event = await createEvent();
    const limits = [5, 6, 7, 8, 9];
    await Promise.all(
      limits.map((buyerLimit) =>
        as(admin.token)
          .patch(`/v1/events/${event.id}`)
          .send({ buyerLimit })
          .expect(200),
      ),
    );
    const changes = await prisma.eventBuyerLimitChange.findMany({
      where: { eventId: event.id },
      orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
    });
    expect(changes).toHaveLength(5);
    // Each change starts from the limit the previous one left: no lost update.
    expect(changes[0].oldLimit).toBe(20);
    for (let i = 1; i < changes.length; i++)
      expect(changes[i].oldLimit).toBe(changes[i - 1].newLimit);
    const saved = await prisma.event.findUniqueOrThrow({
      where: { id: event.id },
    });
    expect(saved.buyerLimit).toBe(changes[4].newLimit);
  });

  it('will not delete an EVENT with limit history, but deletes one without', async () => {
    const kept = await createEvent();
    await as(admin.token)
      .patch(`/v1/events/${kept.id}`)
      .send({ buyerLimit: 3 })
      .expect(200);
    const res = await as(admin.token).delete(`/v1/events/${kept.id}`);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'event_in_use' });

    const gone = await createEvent();
    await as(admin.token)
      .put(`/v1/events/${gone.id}/assignments/${checker.id}`)
      .expect(204);
    await as(admin.token).delete(`/v1/events/${gone.id}`).expect(204);
    await as(admin.token).get(`/v1/events/${gone.id}`).expect(404);
  });
});

describe('checker assignments', () => {
  it('a checker sees only the EVENTs they are assigned to; others answer 404', async () => {
    const mine = await createEvent();
    const other = await createEvent({ ...newYear, name: 'Өөр EVENT' });
    await as(admin.token)
      .put(`/v1/events/${mine.id}/assignments/${checker.id}`)
      .expect(204);
    await as(admin.token)
      .put(`/v1/events/${mine.id}/assignments/${checker.id}`)
      .expect(204); // idempotent

    const list = await as(checker.token).get('/v1/events');
    expect(bodyOf<{ data: EventBody[] }>(list).data.map((e) => e.id)).toEqual([
      mine.id,
    ]);
    await as(checker.token).get(`/v1/events/${mine.id}`).expect(200);
    const hidden = await as(checker.token).get(`/v1/events/${other.id}`);
    expect(hidden.status).toBe(404);
    expect(hidden.body).toMatchObject({ code: 'not_found' });

    const assigned = await as(admin.token).get(
      `/v1/events/${mine.id}/assignments`,
    );
    expect(assigned.body).toMatchObject({
      data: [{ staffId: checker.id, email: 'checker@an.test' }],
    });

    await as(admin.token)
      .delete(`/v1/events/${mine.id}/assignments/${checker.id}`)
      .expect(204);
    await as(admin.token)
      .delete(`/v1/events/${mine.id}/assignments/${checker.id}`)
      .expect(204);
    await as(checker.token).get(`/v1/events/${mine.id}`).expect(404);
  });

  it('assigns only checkers, and only to an EVENT that exists', async () => {
    const event = await createEvent();
    const res = await as(admin.token).put(
      `/v1/events/${event.id}/assignments/${admin.id}`,
    );
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      errors: [{ field: 'staffId', code: 'not_checker' }],
    });
    await as(admin.token)
      .put(
        `/v1/events/0190a000-0000-7000-8000-000000000000/assignments/${checker.id}`,
      )
      .expect(404);
  });
});
