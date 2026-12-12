import type { Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import {
  bodyOf,
  createStaff,
  createTestApp,
  resetDatabase,
  signIn,
  signInBuyer,
  type TestApp,
} from './app.js';

let app: TestApp;
let server: Server;
let prisma: PrismaService;
let ipCounter = 0;
let buyerToken = '';

beforeAll(async () => {
  app = await createTestApp();
  server = app.getHttpServer();
  prisma = app.get(PrismaService);
});
beforeEach(async () => {
  await resetDatabase(prisma);
  buyerToken = '';
  await buyerAuth();
});
afterAll(() => app.close());

const HOUR = 60 * 60 * 1000;

async function openEvent(change: object = {}) {
  const now = Date.now();
  return prisma.event.create({
    data: {
      name: 'Шинэ жил 2027',
      location: 'Төв цэнгэлдэх',
      capacity: 100,
      startsAt: new Date(now + 48 * HOUR),
      salesOpenAt: new Date(now - HOUR),
      salesCloseAt: new Date(now + 24 * HOUR),
      ...change,
    },
  });
}

const buyer = {
  lastName: 'Бат',
  firstName: 'Дорж',
  email: 'Bat@Example.mn',
  phone: '99112233',
};

interface Created {
  token: string;
  order: { id: string; amount: number; status: string; quantity: number };
}

async function buyerAuth(email = `buyer${String(++ipCounter)}@example.mn`) {
  const session = await signInBuyer(server, {
    sub: `sub-${email}`,
    email,
    name: 'Buyer',
  });
  buyerToken = session.accessToken;
  return buyerToken;
}

/** Each call comes from a fresh IP unless one is given, so the IP limit stays out of the way. */
function order(
  eventId: string,
  body: object,
  ip = `10.0.0.${String(++ipCounter % 250)}`,
  accessToken = buyerToken,
) {
  const req = request(server)
    .post(`/v1/public/events/${eventId}/orders`)
    .set('X-Forwarded-For', ip)
    .send(body);
  return accessToken ? req.set('Authorization', `Bearer ${accessToken}`) : req;
}

describe('holding seats (§2, D-19, D-20)', () => {
  it('requires buyer sign-in and only exposes an order to its owner', async () => {
    const event = await openEvent();
    const body = { ...buyer, quantity: 1 };
    const anonymous = await order(event.id, body, undefined, '').expect(401);
    expect(anonymous.body).toMatchObject({ code: 'unauthenticated' });
    const staff = await createStaff(prisma, 'admin');
    const staffToken = (await signIn(server, staff.email)).accessToken;
    const staffOrder = await order(
      event.id,
      body,
      undefined,
      staffToken,
    ).expect(401);
    expect(staffOrder.body).toMatchObject({ code: 'unauthenticated' });
    expect(await prisma.order.count()).toBe(0);

    const { data: created } = bodyOf<{ data: Created }>(
      await order(event.id, body).expect(201),
    );
    const other = await signInBuyer(server, {
      sub: 'other-buyer',
      email: buyer.email,
    });
    const path = `/v1/public/orders/${created.token}`;
    const otherView = await request(server)
      .get(path)
      .auth(other.accessToken, { type: 'bearer' })
      .expect(404);
    expect(otherView.body).toMatchObject({ code: 'not_found' });
    const otherPayment = await request(server)
      .post(`${path}/payment`)
      .auth(other.accessToken, { type: 'bearer' })
      .expect(404);
    expect(otherPayment.body).toMatchObject({ code: 'not_found' });
    const list = () => request(server).get('/v1/public/orders');
    expect(
      (await list().auth(other.accessToken, { type: 'bearer' }).expect(200))
        .body,
    ).toEqual({ data: [] });
    expect(
      (await list().auth(buyerToken, { type: 'bearer' }).expect(200)).body,
    ).toMatchObject({
      data: [{ id: created.order.id }],
    });
  });

  it('holds seats for 15 minutes at the current price and returns a one-time private link', async () => {
    const event = await openEvent({ price: 50_000 });
    const before = Date.now();
    const res = await order(event.id, { ...buyer, quantity: 3 });
    expect(res.status).toBe(201);
    const { data } = bodyOf<{
      data: Created & { order: { expiresAt: string; buyer: object } };
    }>(res);
    expect(data.order).toMatchObject({
      quantity: 3,
      unitPrice: 50_000,
      amount: 150_000,
      status: 'reserved',
      buyer: { phone: '99**22**', email: 'b***@example.mn' },
    });
    const hold = Date.parse(data.order.expiresAt) - before;
    expect(hold).toBeGreaterThan(14 * 60_000);
    expect(hold).toBeLessThanOrEqual(15 * 60_000 + 5_000);
    const saved = await prisma.order.findFirstOrThrow();
    expect(saved).toMatchObject({ email: 'bat@example.mn', phone: '99112233' });
    expect(JSON.stringify(saved)).not.toContain(data.token);

    // A later price change leaves the order's amount alone (§2.3).
    await prisma.event.update({
      where: { id: event.id },
      data: { price: 90_000 },
    });
    const link = await request(server)
      .get(`/v1/public/orders/${data.token}`)
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(link.status).toBe(200);
    expect(link.body).toMatchObject({
      data: { amount: 150_000, unitPrice: 50_000 },
    });
  });

  it('allows 12+8 at limit 20 and refuses 12+9, counting one phone however it is written', async () => {
    const event = await openEvent();
    await order(event.id, { ...buyer, quantity: 12 }).expect(201);
    const over = await order(event.id, {
      ...buyer,
      phone: '+976 9911-2233',
      quantity: 9,
    });
    expect(over.status).toBe(409);
    expect(over.body).toMatchObject({
      code: 'buyer_limit_reached',
      errors: [{ field: 'quantity', params: { remaining: 8 } }],
    });
    await order(event.id, {
      ...buyer,
      phone: '976 99 11 22 33',
      quantity: 8,
    }).expect(201);
    // Another phone has its own limit.
    await order(event.id, { ...buyer, phone: '88112233', quantity: 20 }).expect(
      201,
    );
  });

  it('allows 5 at limit 5 and refuses 6 as bad input', async () => {
    const event = await openEvent({ buyerLimit: 5 });
    const over = await order(event.id, { ...buyer, quantity: 6 });
    expect(over.status).toBe(422);
    expect(over.body).toMatchObject({
      errors: [
        { field: 'quantity', code: 'out_of_range', params: { min: 1, max: 5 } },
      ],
    });
    await order(event.id, { ...buyer, quantity: 5 }).expect(201);
  });

  it('refuses orders before the window opens and from the moment it closes', async () => {
    const early = await openEvent({ salesOpenAt: new Date(Date.now() + HOUR) });
    expect(
      (await order(early.id, { ...buyer, quantity: 1 })).body,
    ).toMatchObject({
      code: 'sales_not_open',
    });
    const closed = await openEvent({
      salesCloseAt: new Date(Date.now() - 1),
      salesOpenAt: new Date(Date.now() - 2 * HOUR),
    });
    const res = await order(closed.id, { ...buyer, quantity: 1 });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'sales_closed' });
  });

  it('never oversells the last seats under concurrent orders', async () => {
    const event = await openEvent({ capacity: 10, buyerLimit: 10 });
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        order(event.id, {
          ...buyer,
          phone: `9900${String(1000 + i)}`,
          quantity: 2,
        }),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(5);
    expect(statuses.filter((s) => s === 409)).toHaveLength(7);
    const held = await prisma.order.aggregate({ _sum: { quantity: true } });
    expect(held._sum.quantity).toBe(10);
  });

  it('frees an expired hold for seats and for the buyer limit', async () => {
    const event = await openEvent({ capacity: 5, buyerLimit: 5 });
    await order(event.id, { ...buyer, quantity: 5 }).expect(201);
    await order(event.id, { ...buyer, phone: '88112233', quantity: 1 }).expect(
      409,
    );
    await prisma.order.updateMany({
      data: {
        expiresAt: new Date(Date.now() - 1000),
        createdAt: new Date(Date.now() - 2000),
      },
    });
    await order(event.id, { ...buyer, quantity: 5 }).expect(201);
  });

  it('keeps capacity at or above paid seats and valid holds, ignoring expired ones (§2.1)', async () => {
    const event = await openEvent({ capacity: 30 });
    await order(event.id, { ...buyer, quantity: 4 }).expect(201);
    await order(event.id, { ...buyer, phone: '88112233', quantity: 3 }).expect(
      201,
    );
    await prisma.order.updateMany({
      where: { phone: '88112233' },
      data: { status: 'paid', soldAt: new Date() },
    });
    await order(event.id, { ...buyer, phone: '95112233', quantity: 5 }).expect(
      201,
    );
    await prisma.order.updateMany({
      where: { phone: '95112233' },
      data: {
        expiresAt: new Date(Date.now() - 1000),
        createdAt: new Date(Date.now() - 2000),
      },
    });
    await createStaff(prisma, 'admin');
    const { accessToken } = await signIn(server, 'admin@an.test');
    const patch = (capacity: number) =>
      request(server)
        .patch(`/v1/events/${event.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ capacity, buyerLimit: 5 });
    const below = await patch(6);
    expect(below.status).toBe(422);
    expect(below.body).toMatchObject({
      errors: [{ field: 'capacity', code: 'out_of_range', params: { min: 7 } }],
    });
    await patch(7).expect(200);
  });

  it.each([
    [{ phone: '1234' }, 'phone', 'invalid_format'],
    [{ email: 'no-at' }, 'email', 'invalid_format'],
    [{ quantity: 0 }, 'quantity', 'out_of_range'],
    [{ firstName: ' ' }, 'firstName', 'required'],
    // NUL would be a 500 from PostgreSQL; every text field refuses it up front.
    [{ lastName: 'Б\u0000ат' }, 'lastName', 'invalid_format'],
  ])('refuses %j', async (change, field, code) => {
    const event = await openEvent();
    const res = await order(event.id, { ...buyer, quantity: 1, ...change });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ errors: [{ field, code }] });
  });

  it('holds a parallel burst from one IP to 5 orders', async () => {
    const event = await openEvent();
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        order(
          event.id,
          { ...buyer, phone: '95112233', quantity: 1 },
          '10.9.9.7',
        ),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429, 429, 429]);
  });

  it('lets one IP create 5 orders in 10 minutes, then answers 429', async () => {
    const event = await openEvent();
    for (let i = 0; i < 5; i++)
      await order(event.id, { ...buyer, quantity: 1 }, '10.9.9.9').expect(201);
    const res = await order(event.id, { ...buyer, quantity: 1 }, '10.9.9.9');
    expect(res.status).toBe(429);
    expect(Number(res.header['retry-after'])).toBeGreaterThan(9 * 60);
    await order(event.id, { ...buyer, quantity: 1 }, '10.9.9.8').expect(201);
  });

  it('keeps one IPv6 /64 within one buyer limit of running holds, whatever the phones; paid orders do not count (D-42)', async () => {
    const event = await openEvent({ buyerLimit: 4 });
    const from = (host: string, phone: string, quantity: number) =>
      order(event.id, { ...buyer, phone, quantity }, `2001:db8:0:7::${host}`);
    const first = await from('1', '95000001', 3).expect(201);
    const over = await from('2', '95000002', 2);
    expect(over.status).toBe(429);
    expect(Number(over.header['retry-after'])).toBeGreaterThan(14 * 60);
    await from('3', '95000003', 1).expect(201);
    // Another /64 is another caller.
    await order(
      event.id,
      { ...buyer, phone: '95000004', quantity: 4 },
      '2001:db8:0:8::1',
    ).expect(201);
    const { id } = bodyOf<{ data: Created }>(first).data.order;
    await prisma.order.update({
      where: { id },
      data: { status: 'paid', soldAt: new Date() },
    });
    await from('4', '95000005', 3).expect(201);
  });
});

describe('public EVENTs and the private link (D-23)', () => {
  it('shows not-started EVENTs with exact free seats and no capacity', async () => {
    const event = await openEvent({ capacity: 30 });
    await openEvent({
      name: 'Өнгөрсөн',
      startsAt: new Date(Date.now() - HOUR),
      salesOpenAt: new Date(Date.now() - 3 * HOUR),
      salesCloseAt: new Date(Date.now() - 2 * HOUR),
    });
    await order(event.id, { ...buyer, quantity: 4 }).expect(201);
    const list = await request(server).get('/v1/public/events');
    expect(list.body).toEqual({
      data: [
        expect.objectContaining({
          id: event.id,
          availableSeats: 26,
          salesOpen: true,
        }),
      ],
    });
    expect(list.body).not.toHaveProperty('data.0.capacity');
    await request(server).get(`/v1/public/events/${event.id}`).expect(200);
  });

  it('shows each link its own order only', async () => {
    const event = await openEvent();
    const a = bodyOf<{ data: Created }>(
      await order(event.id, { ...buyer, quantity: 1 }).expect(201),
    ).data;
    const b = bodyOf<{ data: Created }>(
      await order(event.id, {
        ...buyer,
        phone: '88112233',
        quantity: 2,
      }).expect(201),
    ).data;
    const link = await request(server)
      .get(`/v1/public/orders/${a.token}`)
      .set('Authorization', `Bearer ${buyerToken}`);
    const shown = bodyOf<{ data: { id: string; quantity: number } }>(link).data;
    expect(shown).toMatchObject({ id: a.order.id, quantity: 1 });
    expect(shown.id).not.toBe(b.order.id);
  });

  it('answers 404 for an unknown or malformed token', async () => {
    await request(server)
      .get('/v1/public/orders/nope')
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(404);
    await request(server)
      .get(`/v1/public/orders/${'x'.repeat(200)}`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(404);
  });
});
