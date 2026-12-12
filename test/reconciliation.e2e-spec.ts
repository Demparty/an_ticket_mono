import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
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
let adminToken: string;
let checkerToken: string;

beforeAll(async () => {
  app = await createTestApp();
  server = app.getHttpServer();
  prisma = app.get(PrismaService);
});
beforeEach(async () => {
  await resetDatabase(prisma);
  const admin = await createStaff(prisma, 'admin');
  const checker = await createStaff(prisma, 'checker');
  adminToken = (await signIn(server, admin.email)).accessToken;
  checkerToken = (await signIn(server, checker.email)).accessToken;
});
afterAll(() => app.close());

const HOUR = 60 * 60 * 1000;

async function event(capacity = 10, buyerLimit = 10) {
  const now = Date.now();
  return (
    await prisma.event.create({
      data: {
        name: 'Шинэ жил 2027',
        location: 'Төв',
        capacity,
        buyerLimit,
        price: 50_000,
        startsAt: new Date(now + 48 * HOUR),
        salesOpenAt: new Date(now - HOUR),
        salesCloseAt: new Date(now + 24 * HOUR),
      },
    })
  ).id;
}

/** An order of `quantity` seats; `paid` sells it, otherwise it is expired with a mismatched payment. */
async function order(
  eventId: string,
  { quantity = 3, phone = '99112233', paid = false } = {},
) {
  const now = Date.now();
  const created = await prisma.order.create({
    data: {
      eventId,
      lastName: 'Бат',
      firstName: 'Дорж',
      email: 'bat@example.mn',
      phone,
      quantity,
      unitPrice: 50_000,
      amount: quantity * 50_000,
      status: paid ? 'paid' : 'expired',
      soldAt: paid ? new Date(now - 1500) : null,
      createdAt: new Date(now - 2000),
      expiresAt: new Date(now - 1000),
      tokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
      ipKey: createHash('sha256').update('127.0.0.1').digest('hex'),
    },
  });
  if (paid) return { orderId: created.id, paymentId: '' };
  const payment = await prisma.payment.create({
    data: {
      orderId: created.id,
      invoiceId: `inv-${created.id}`,
      amount: created.amount,
      status: 'mismatch',
      paidAmount: created.amount - 1,
      paidAt: new Date(),
      qrText: 'qr',
      qrImage: 'png',
      urls: [],
      invoiceExpiresAt: new Date(now + 24 * HOUR),
    },
  });
  return { orderId: created.id, paymentId: payment.id };
}

const as = (token: string) => ({
  list: () =>
    request(server)
      .get('/v1/payments/reconciliation')
      .set('Authorization', `Bearer ${token}`),
  act: (
    paymentId: string,
    action: 'issue' | 'refund-mark',
    reason = 'Шалгав',
  ) =>
    request(server)
      .post(`/v1/payments/${paymentId}/${action}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason }),
});

const statusOf = async (orderId: string) => ({
  order: (await prisma.order.findUniqueOrThrow({ where: { id: orderId } }))
    .status,
  payment: (await prisma.payment.findUniqueOrThrow({ where: { orderId } }))
    .status,
});

describe('reconciliation (p3-reconcile)', () => {
  it('is for admins only', async () => {
    const { paymentId } = await order(await event());
    await as(checkerToken).list().expect(403);
    await as(checkerToken).act(paymentId, 'issue').expect(403);
    await as(checkerToken).act(paymentId, 'refund-mark').expect(403);
    await request(server).get('/v1/payments/reconciliation').expect(401);
    for (const action of ['issue', 'refund-mark'])
      await request(server)
        .post(`/v1/payments/${paymentId}/${action}`)
        .send({ reason: 'x' })
        .expect(401);
    const kept = await prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
    });
    expect(kept.status).toBe('mismatch');
  });

  it('lists the mismatch with the buyer unmasked and no resolution', async () => {
    const { paymentId, orderId } = await order(await event());
    const res = await as(adminToken).list().expect(200);
    expect(res.body).toEqual({
      data: [
        expect.objectContaining({
          id: paymentId,
          status: 'mismatch',
          amount: 150_000,
          paidAmount: 149_999,
          resolution: null,
          order: expect.objectContaining({
            id: orderId,
            status: 'expired',
            buyer: expect.objectContaining({
              phone: '99112233',
              email: 'bat@example.mn',
            }) as unknown,
          }) as unknown,
        }),
      ],
    });
  });

  it('lists an orphan payment as read-only reconciliation', async () => {
    const { orderId } = await order(await event());
    await prisma.orphanPayment.create({
      data: {
        invoiceId: 'inv-orphan-list',
        orderId,
        paidAmount: 150_000,
        paidAt: new Date('2026-12-11T10:00:00Z'),
      },
    });
    const res = await as(adminToken).list().expect(200);
    const rows = bodyOf<{
      data: Array<{
        status: string;
        invoiceId: string;
        amount: number;
        paidAmount: number;
        resolution: unknown;
        order: { id: string };
      }>;
    }>(res).data;
    const orphan = rows.find((row) => row.invoiceId === 'inv-orphan-list');
    expect(orphan).toMatchObject({
      status: 'orphan',
      invoiceId: 'inv-orphan-list',
      amount: 150_000,
      paidAmount: 150_000,
      resolution: null,
      order: { id: orderId },
    });
  });

  it('issues by hand when seats fit, past the phone limit, and records who, when and why', async () => {
    const eventId = await event(6, 3);
    await order(eventId, { paid: true });
    const { paymentId, orderId } = await order(eventId);
    const res = await as(adminToken)
      .act(paymentId, 'issue', ' Гараар олгов ')
      .expect(200);
    expect(
      bodyOf<{ data: { status: string; resolution: object } }>(res).data,
    ).toMatchObject({
      status: 'issued_manually',
      order: { status: 'paid' },
      resolution: { by: { name: 'Админ' }, reason: 'Гараар олгов' },
    });
    expect(await statusOf(orderId)).toEqual({
      order: 'paid',
      payment: 'issued_manually',
    });
    // Sold through markPaid: the sale time is recorded (D-39).
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).soldAt,
    ).toBeInstanceOf(Date);
    // Sold through markPaid, so tickets are issued; numbering starts at 1 (the seeded paid order has none).
    expect(
      (await prisma.ticket.findMany({ where: { orderId } })).map(
        (t) => t.number,
      ),
    ).toEqual([1, 2, 3]);
  });

  it('answers 409 sold_out when the seats are gone, and keeps the mismatch open', async () => {
    const eventId = await event(3, 3);
    await order(eventId, { paid: true, phone: '88112233' });
    const { paymentId, orderId } = await order(eventId);
    const res = await as(adminToken).act(paymentId, 'issue');
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'sold_out' });
    expect(await statusOf(orderId)).toEqual({
      order: 'expired',
      payment: 'mismatch',
    });
  });

  it('marks a refund without touching the order, once', async () => {
    const { paymentId, orderId } = await order(await event());
    const admin = await prisma.staff.findFirstOrThrow({
      where: { role: 'admin' },
    });
    const before = Date.now();
    const res = await as(adminToken)
      .act(paymentId, 'refund-mark', 'Хаан банкаар буцаав')
      .expect(200);
    const { resolution } = bodyOf<{
      data: { resolution: { by: { id: string }; at: string; reason: string } };
    }>(res).data;
    expect(resolution).toMatchObject({
      by: { id: admin.id, name: 'Админ' },
      reason: 'Хаан банкаар буцаав',
    });
    expect(new Date(resolution.at).getTime()).toBeGreaterThanOrEqual(
      before - 1000,
    );
    const listed = await as(adminToken).list().expect(200);
    expect(listed.body).toMatchObject({
      data: [{ id: paymentId, status: 'refund_marked', resolution }],
    });
    expect(await statusOf(orderId)).toEqual({
      order: 'expired',
      payment: 'refund_marked',
    });
    for (const action of ['refund-mark', 'issue'] as const) {
      const again = await as(adminToken).act(paymentId, action);
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ code: 'payment_resolved' });
    }
  });

  it('lets one of two parallel decisions win', async () => {
    const { paymentId } = await order(await event());
    const results = await Promise.all([
      as(adminToken).act(paymentId, 'issue'),
      as(adminToken).act(paymentId, 'refund-mark'),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results.find((r) => r.status === 200);
    const stored = await prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
    });
    expect(stored.status).toBe(
      bodyOf<{ data: { status: string } }>(winner ?? { body: null }).data
        .status,
    );
    expect(stored.resolvedAt).not.toBeNull();
  });

  it('answers 404 for no payment or a pending one, 422 for a missing or long reason, 409 once paid', async () => {
    await as(adminToken).act(randomUUID(), 'issue').expect(404);
    await as(adminToken).act('nope', 'issue').expect(404);
    const { paymentId } = await order(await event());
    await prisma.payment.update({
      where: { id: paymentId },
      data: { status: 'pending', paidAmount: null, paidAt: null },
    });
    await as(adminToken).act(paymentId, 'refund-mark').expect(404);
    const res = await as(adminToken).act(paymentId, 'issue', '  ');
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      errors: [{ field: 'reason', code: 'required' }],
    });
    const long = await as(adminToken).act(paymentId, 'issue', 'x'.repeat(501));
    expect(long.body).toMatchObject({
      errors: [{ field: 'reason', code: 'too_long', params: { max: 500 } }],
    });
    // Settled by Verify.MN meanwhile: a decision is too late.
    await prisma.payment.update({
      where: { id: paymentId },
      data: { status: 'paid', paidAmount: 150_000, paidAt: new Date() },
    });
    const late = await as(adminToken).act(paymentId, 'issue');
    expect(late.status).toBe(409);
    expect(late.body).toMatchObject({ code: 'payment_resolved' });
  });
});
