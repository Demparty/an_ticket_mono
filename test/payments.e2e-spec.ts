import type { Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import { Problem } from '../src/platform/problems/problem.js';
import type { Invoice, InvoiceRequest } from '../src/payments/verify-mn.js';
import { VerifyMn } from '../src/payments/verify-mn.js';
import { bodyOf, createTestApp, resetDatabase, type TestApp } from './app.js';

/** Verify.MN as the tests need it: counts calls, answers one invoice per Idempotency-Key, or fails on demand. */
class FakeVerifyMn {
  calls: InvoiceRequest[] = [];
  failing = false;

  createInvoice(req: InvoiceRequest): Promise<Invoice> {
    this.calls.push(req);
    if (this.failing)
      return Promise.reject(new Problem(502, 'upstream_unavailable'));
    return Promise.resolve({
      invoiceId: `inv-${req.orderId}`,
      qrText: `qr-${req.orderId}`,
      qrImage: 'png',
      urls: [{ name: 'Хаан банк', logo: 'https://l', link: 'khanbank://q' }],
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
  }
}

let app: TestApp;
let server: Server;
let prisma: PrismaService;
const verifyMn = new FakeVerifyMn();
let ip = 0;

beforeAll(async () => {
  app = await createTestApp((b) =>
    b.overrideProvider(VerifyMn).useValue(verifyMn),
  );
  server = app.getHttpServer();
  prisma = app.get(PrismaService);
});
beforeEach(async () => {
  await resetDatabase(prisma);
  verifyMn.calls = [];
  verifyMn.failing = false;
});
afterAll(() => app.close());

const HOUR = 60 * 60 * 1000;

/** A fresh reserved order through the API; returns its token and id. */
async function reservedOrder() {
  const now = Date.now();
  const event = await prisma.event.create({
    data: {
      name: 'Шинэ жил 2027',
      location: 'Төв цэнгэлдэх',
      capacity: 100,
      price: 50_000,
      startsAt: new Date(now + 48 * HOUR),
      salesOpenAt: new Date(now - HOUR),
      salesCloseAt: new Date(now + 24 * HOUR),
    },
  });
  const res = await request(server)
    .post(`/v1/public/events/${event.id}/orders`)
    .set('X-Forwarded-For', `10.1.0.${String(++ip % 250)}`)
    .send({
      lastName: 'Бат',
      firstName: 'Дорж',
      email: 'bat@example.mn',
      phone: '99112233',
      quantity: 3,
    })
    .expect(201);
  return bodyOf<{ data: { token: string; order: { id: string } } }>(res).data;
}

const pay = (token: string) =>
  request(server).post(`/v1/public/orders/${token}/payment`);

describe('POST /public/orders/{token}/payment (p3-invoice)', () => {
  it('creates one invoice for the order amount and returns it again on repeat', async () => {
    const { token, order } = await reservedOrder();
    const first = await pay(token).expect(200);
    expect(first.body).toMatchObject({
      data: {
        amount: 150_000,
        qrText: `qr-${order.id}`,
        urls: [{ name: 'Хаан банк' }],
      },
    });
    await pay(token).expect(200);
    expect(verifyMn.calls).toHaveLength(1);
    expect(verifyMn.calls[0]).toMatchObject({
      orderId: order.id,
      amount: 150_000,
    });
    const saved = await prisma.payment.findUniqueOrThrow({
      where: { orderId: order.id },
    });
    expect(saved).toMatchObject({ status: 'pending', amount: 150_000 });
  });

  it('stores one payment when requests arrive together', async () => {
    const { token } = await reservedOrder();
    const results = await Promise.all([pay(token), pay(token), pay(token)]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await prisma.payment.count()).toBe(1);
  });

  it('answers 409 for an expired hold, a paid or expired order, 404 for an unknown token', async () => {
    const expired = await reservedOrder();
    await prisma.order.update({
      where: { id: expired.order.id },
      data: {
        expiresAt: new Date(Date.now() - 1000),
        createdAt: new Date(Date.now() - 2000),
      },
    });
    const res = await pay(expired.token);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'order_not_payable' });
    const paid = await reservedOrder();
    await prisma.order.update({
      where: { id: paid.order.id },
      data: { status: 'paid' },
    });
    expect((await pay(paid.token)).body).toMatchObject({
      code: 'order_not_payable',
    });
    const lapsed = await reservedOrder();
    await prisma.order.update({
      where: { id: lapsed.order.id },
      data: { status: 'expired' },
    });
    expect((await pay(lapsed.token)).status).toBe(409);
    await pay('nope').expect(404);
    expect(verifyMn.calls).toHaveLength(0);
  });

  it('answers 502 when Verify.MN fails, keeps the order, and works on retry', async () => {
    const { token, order } = await reservedOrder();
    verifyMn.failing = true;
    const res = await pay(token);
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ code: 'upstream_unavailable' });
    expect(await prisma.payment.count()).toBe(0);
    const kept = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(kept.status).toBe('reserved');
    verifyMn.failing = false;
    await pay(token).expect(200);
  });
});
