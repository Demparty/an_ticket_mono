import type { Server } from 'node:http';
import request from 'supertest';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import { Problem } from '../src/platform/problems/problem.js';
import {
  CallbackSignature,
  signCallback,
} from '../src/payments/callback-signature.js';
import type {
  Invoice,
  InvoiceRequest,
  InvoiceStatus,
} from '../src/payments/verify-mn.js';
import { HoldExpiry } from '../src/payments/services/hold-expiry.service.js';
import { VerifyMn } from '../src/payments/verify-mn.js';
import { TicketLinks } from '../src/tickets/ticket-links.js';
import { randomUUID } from 'node:crypto';
import {
  bodyOf,
  createStaff,
  createTestApp,
  resetDatabase,
  signIn,
  signInBuyer,
  type TestApp,
} from './app.js';

/** Verify.MN as the tests need it: counts calls, answers one invoice per Idempotency-Key, or fails on demand. */
class FakeVerifyMn {
  calls: InvoiceRequest[] = [];
  lookups: string[] = [];
  failing = false;
  /** What GET /qpay/invoices/{id} answers; an unknown invoice is OPEN. */
  states = new Map<string, InvoiceStatus>();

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

  getInvoice(invoiceId: string): Promise<InvoiceStatus> {
    this.lookups.push(invoiceId);
    if (this.failing)
      return Promise.reject(new Problem(502, 'upstream_unavailable'));
    return Promise.resolve(
      this.states.get(invoiceId) ?? {
        status: 'OPEN',
        amount: 150_000,
        paidAt: null,
      },
    );
  }
}

const SECRET = 'test-callback-secret';

let app: TestApp;
let server: Server;
let prisma: PrismaService;
const verifyMn = new FakeVerifyMn();
let ip = 0;

beforeAll(async () => {
  app = await createTestApp((b) =>
    b
      .overrideProvider(VerifyMn)
      .useValue(verifyMn)
      .overrideProvider(CallbackSignature)
      .useValue(new CallbackSignature([SECRET])),
  );
  server = app.getHttpServer();
  prisma = app.get(PrismaService);
});
beforeEach(async () => {
  await resetDatabase(prisma);
  verifyMn.calls = [];
  verifyMn.lookups = [];
  verifyMn.failing = false;
  verifyMn.states.clear();
  buyerToken = '';
});
afterAll(() => app.close());

const HOUR = 60 * 60 * 1000;

async function openEvent(capacity = 100) {
  const now = Date.now();
  const event = await prisma.event.create({
    data: {
      name: 'Шинэ жил 2027',
      location: 'Төв цэнгэлдэх',
      capacity,
      buyerLimit: Math.min(capacity, 20),
      price: 50_000,
      startsAt: new Date(now + 48 * HOUR),
      salesOpenAt: new Date(now - HOUR),
      salesCloseAt: new Date(now + 24 * HOUR),
    },
  });
  return event.id;
}

let buyerToken = '';

async function buyerAuth(email = 'buyer@example.mn', sub = 'buyer-sub-1') {
  const session = await signInBuyer(server, { sub, email, name: 'Buyer' });
  buyerToken = session.accessToken;
  return buyerToken;
}

/** A fresh reserved order for 3 seats through the API; returns its token and id. */
async function reservedOrder(
  eventId?: string,
  phone = '99112233',
  quantity = 3,
) {
  if (!buyerToken) await buyerAuth();
  const res = await request(server)
    .post(`/v1/public/events/${eventId ?? (await openEvent())}/orders`)
    .set('Authorization', `Bearer ${buyerToken}`)
    .set('X-Forwarded-For', `10.1.0.${String(++ip % 250)}`)
    .send({
      lastName: 'Бат',
      firstName: 'Дорж',
      email: 'bat@example.mn',
      phone,
      quantity,
    })
    .expect(201);
  return bodyOf<{ data: { token: string; order: { id: string } } }>(res).data;
}

const pay = (token: string) =>
  request(server)
    .post(`/v1/public/orders/${token}/payment`)
    .set('Authorization', `Bearer ${buyerToken}`);

describe('POST /public/orders/{token}/payment (p3-invoice)', () => {
  beforeEach(async () => {
    await buyerAuth();
  });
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
      data: { status: 'paid', soldAt: new Date() },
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

/** Verify.MN's GET callback for the order's invoice, signed with `secret` at `t` (unix seconds). */
function callback(
  orderId: string,
  {
    secret = SECRET,
    t = Math.floor(Date.now() / 1000),
    invoiceId = `inv-${orderId}`,
  } = {},
) {
  const url = `/v1/payments/verify-mn/callback?order=${orderId}&invoiceId=${encodeURIComponent(invoiceId)}&status=PAID&amount=150000&paidAt=2026-12-11T10%3A00%3A00%2B08%3A00`;
  const s = signCallback(secret, String(t), url).toString('hex');
  return request(server)
    .get(url)
    .set('x-verify-signature', `t=${String(t)},s=${s}`);
}

/** An order with its invoice created, and Verify.MN reporting it paid for `amount`. */
async function invoicedOrder(
  eventId?: string,
  phone?: string,
  amount = 150_000,
) {
  const { token, order } = await reservedOrder(eventId, phone);
  await pay(token).expect(200);
  verifyMn.states.set(`inv-${order.id}`, {
    status: 'PAID',
    amount,
    paidAt: new Date(),
  });
  return { token, id: order.id };
}

/** Stored invoice for the order. */
const paymentOf = (orderId: string) =>
  prisma.payment.findUniqueOrThrow({ where: { orderId } });

const statusOf = async (orderId: string) => ({
  order: (await prisma.order.findUniqueOrThrow({ where: { id: orderId } }))
    .status,
  payment: (await prisma.payment.findUniqueOrThrow({ where: { orderId } }))
    .status,
});

/** Moves the order's hold into the past, as if the buyer paid after it lapsed. */
const lapse = (orderId: string) =>
  prisma.order.update({
    where: { id: orderId },
    data: {
      expiresAt: new Date(Date.now() - 1000),
      createdAt: new Date(Date.now() - 2000),
    },
  });

describe('GET /payments/verify-mn/callback (p3-callback)', () => {
  it('refuses a wrong, stale or missing signature and changes nothing', async () => {
    const { token, id } = await invoicedOrder();
    for (const res of [
      await callback(id, { secret: 'other' }),
      await callback(id, { t: Math.floor(Date.now() / 1000) - 6 * 60 }),
      await request(server).get(
        `/v1/payments/verify-mn/callback?order=${id}&invoiceId=inv-${id}`,
      ),
    ]) {
      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ code: 'invalid_signature' });
    }
    // Neither a bad callback nor the buyer returning to the site marks the order paid.
    const view = await request(server)
      .get(`/v1/public/orders/${token}`)
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(view.body).toMatchObject({ data: { status: 'reserved' } });
    expect(await statusOf(id)).toEqual({
      order: 'reserved',
      payment: 'pending',
    });
  });

  it('marks the order paid once, however many callbacks arrive and together', async () => {
    const { id } = await invoicedOrder();
    const results = await Promise.all([
      callback(id),
      callback(id),
      callback(id),
    ]);
    expect(results.map((r) => r.status)).toEqual([204, 204, 204]);
    const first = await prisma.payment.findUniqueOrThrow({
      where: { orderId: id },
    });
    expect(first).toMatchObject({ status: 'paid', paidAmount: 150_000 });
    await callback(id).expect(204);
    const again = await prisma.payment.findUniqueOrThrow({
      where: { orderId: id },
    });
    expect(again.updatedAt).toEqual(first.updatedAt);
    expect(await statusOf(id)).toEqual({ order: 'paid', payment: 'paid' });
    // Same signed delivery is looked up once (ledger-low): Verify.MN is asked again only by a fresh signature.
    expect(
      verifyMn.lookups.filter((invoiceId) => invoiceId === `inv-${id}`),
    ).toHaveLength(1);
    // Sold through markPaid: the sale time is recorded (D-39).
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: id } })).soldAt,
    ).toBeInstanceOf(Date);
  });

  it('trusts Verify.MN over the query: OPEN changes nothing and asks for a retry', async () => {
    const { id } = await invoicedOrder();
    verifyMn.states.delete(`inv-${id}`);
    await callback(id).expect(502);
    expect(await statusOf(id)).toEqual({
      order: 'reserved',
      payment: 'pending',
    });
  });

  it('sends another amount to reconciliation and leaves the order', async () => {
    const { id } = await invoicedOrder(undefined, undefined, 100_000);
    await callback(id).expect(204);
    expect(await statusOf(id)).toEqual({
      order: 'reserved',
      payment: 'mismatch',
    });
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { orderId: id } }))
        .paidAmount,
    ).toBe(100_000);
  });

  it('sells a late payment while seats remain (D-26), also after the order expired', async () => {
    const lapsed = await invoicedOrder();
    await lapse(lapsed.id);
    await callback(lapsed.id).expect(204);
    expect(await statusOf(lapsed.id)).toEqual({
      order: 'paid',
      payment: 'paid',
    });
    const expired = await invoicedOrder();
    await lapse(expired.id);
    await prisma.order.update({
      where: { id: expired.id },
      data: { status: 'expired' },
    });
    await callback(expired.id).expect(204);
    expect(await statusOf(expired.id)).toEqual({
      order: 'paid',
      payment: 'paid',
    });
  });

  it('sends a late payment to reconciliation when its seats were sold meanwhile', async () => {
    const eventId = await openEvent(3);
    const late = await invoicedOrder(eventId);
    await lapse(late.id);
    await reservedOrder(eventId, '88112233');
    await callback(late.id).expect(204);
    expect(await statusOf(late.id)).toEqual({
      order: 'reserved',
      payment: 'mismatch',
    });
  });

  it('sells a late payment when its seats exactly fit, not past the phone limit (D-26)', async () => {
    const fits = await openEvent(6);
    const late = await invoicedOrder(fits);
    await lapse(late.id);
    await reservedOrder(fits, '88112233');
    await callback(late.id).expect(204);
    expect(await statusOf(late.id)).toEqual({ order: 'paid', payment: 'paid' });
    const limited = await openEvent(10);
    await prisma.event.update({
      where: { id: limited },
      data: { buyerLimit: 3 },
    });
    const overLimit = await invoicedOrder(limited);
    await lapse(overLimit.id);
    await reservedOrder(limited);
    await callback(overLimit.id).expect(204);
    expect(await statusOf(overLimit.id)).toEqual({
      order: 'reserved',
      payment: 'mismatch',
    });
  });

  it('records an unmatched paid invoice as an orphan, once and without touching the order', async () => {
    const { id } = await invoicedOrder();
    const payment = await paymentOf(id);
    const amount = 150_000;
    verifyMn.states.set('inv-other', {
      status: 'PAID',
      amount,
      paidAt: new Date(),
    });
    const dupes = await Promise.all([
      callback(id, { invoiceId: 'inv-other' }),
      callback(id, { invoiceId: 'inv-other' }),
    ]);
    expect(dupes.map((r) => r.status)).toEqual([204, 204]);
    expect(await statusOf(id)).toEqual({
      order: 'reserved',
      payment: 'pending',
    });
    expect(
      await prisma.orphanPayment.findMany({
        where: { invoiceId: 'inv-other' },
      }),
    ).toMatchObject([{ orderId: id, paidAmount: amount }]);
    await callback(id, { invoiceId: 'inv-other' }).expect(204);
    expect(
      await prisma.orphanPayment.count({ where: { invoiceId: 'inv-other' } }),
    ).toBe(1);
    expect(await paymentOf(id)).toMatchObject({
      status: 'pending',
      paidAmount: null,
    });
    expect(payment.status).toBe('pending');
    await callback('not-a-uuid', { invoiceId: 'x' }).expect(404);
    await callback('00000000-0000-7000-8000-000000000000').expect(404);
    verifyMn.failing = true;
    await callback(id).expect(502);
    expect(await statusOf(id)).toEqual({
      order: 'reserved',
      payment: 'pending',
    });
  });

  it('records an orphan when the order has no payment row', async () => {
    const { order } = await reservedOrder();
    verifyMn.states.set('inv-orphan', {
      status: 'PAID',
      amount: 150_000,
      paidAt: new Date(),
    });
    await callback(order.id, { invoiceId: 'inv-orphan' }).expect(204);
    expect(
      await prisma.order.findUniqueOrThrow({ where: { id: order.id } }),
    ).toMatchObject({ status: 'reserved' });
    expect(
      await prisma.payment.findUnique({ where: { orderId: order.id } }),
    ).toBeNull();
    expect(
      await prisma.orphanPayment.findUnique({
        where: { invoiceId: 'inv-orphan' },
      }),
    ).toMatchObject({
      orderId: order.id,
      paidAmount: 150_000,
    });
  });
});

describe('hold expiry job (p3-expiry)', () => {
  const settle = () => app.get(HoldExpiry).settleLapsedHolds();
  const orderStatus = async (id: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id } })).status;

  it('expires lapsed holds without an invoice or with an OPEN or EXPIRED one, and leaves running holds', async () => {
    const running = await reservedOrder();
    const noInvoice = await reservedOrder();
    const open = await invoicedOrder();
    const expired = await invoicedOrder();
    verifyMn.states.set(`inv-${open.id}`, {
      status: 'OPEN',
      amount: 150_000,
      paidAt: null,
    });
    verifyMn.states.set(`inv-${expired.id}`, {
      status: 'EXPIRED',
      amount: 150_000,
      paidAt: null,
    });
    for (const id of [noInvoice.order.id, open.id, expired.id]) await lapse(id);
    await settle();
    expect(await orderStatus(running.order.id)).toBe('reserved');
    for (const id of [noInvoice.order.id, open.id, expired.id])
      expect(await orderStatus(id)).toBe('expired');
    expect(await statusOf(open.id)).toEqual({
      order: 'expired',
      payment: 'pending',
    });
  });

  it('records a PAID invoice and sells the order', async () => {
    const { id } = await invoicedOrder();
    await lapse(id);
    await settle();
    expect(await statusOf(id)).toEqual({ order: 'paid', payment: 'paid' });
    // Sold through markPaid: the sale time is recorded (D-39).
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: id } })).soldAt,
    ).toBeInstanceOf(Date);
  });

  it('expires the order when the PAID amount differs, keeping the payment for reconciliation', async () => {
    const { id } = await invoicedOrder(undefined, undefined, 100_000);
    await lapse(id);
    await settle();
    expect(await statusOf(id)).toEqual({
      order: 'expired',
      payment: 'mismatch',
    });
  });

  it('expires the order when the PAID invoice no longer fits, keeping the payment for reconciliation', async () => {
    const eventId = await openEvent(3);
    const late = await invoicedOrder(eventId);
    await lapse(late.id);
    await reservedOrder(eventId, '88112233');
    await settle();
    expect(await statusOf(late.id)).toEqual({
      order: 'expired',
      payment: 'mismatch',
    });
  });

  it('settles the rest when one order keeps failing', async () => {
    const stuck = await invoicedOrder();
    const fine = await reservedOrder();
    await lapse(stuck.id);
    await lapse(fine.order.id);
    await prisma.payment.update({
      where: { orderId: stuck.id },
      data: { invoiceId: 'inv-broken' },
    });
    const real = verifyMn.getInvoice.bind(verifyMn);
    verifyMn.getInvoice = (id: string) =>
      id === 'inv-broken' ? Promise.reject(new Error('boom')) : real(id);
    try {
      await app.get(HoldExpiry).settleLapsedHolds();
    } finally {
      verifyMn.getInvoice = real;
    }
    expect(await orderStatus(stuck.id)).toBe('reserved');
    expect(await orderStatus(fine.order.id)).toBe('expired');
  });

  it('keeps the order reserved while Verify.MN fails, and settles it on the next run', async () => {
    const { id } = await invoicedOrder();
    await lapse(id);
    verifyMn.failing = true;
    await settle();
    expect(await orderStatus(id)).toBe('reserved');
    verifyMn.failing = false;
    await settle();
    expect(await orderStatus(id)).toBe('paid');
  });
});

describe('tickets on payment (p4-issue)', () => {
  const ticketsOf = (orderId: string) =>
    prisma.ticket.findMany({ where: { orderId }, orderBy: { number: 'asc' } });

  /** An order for `quantity` seats whose invoice Verify.MN reports paid in full. */
  async function paidInvoice(eventId: string, phone: string, quantity: number) {
    const { token, order } = await reservedOrder(eventId, phone, quantity);
    await pay(token).expect(200);
    verifyMn.states.set(`inv-${order.id}`, {
      status: 'PAID',
      amount: quantity * 50_000,
      paidAt: new Date(),
    });
    return order.id;
  }

  it('issues one numbered ticket per seat to orders paid together, once despite a repeated callback', async () => {
    const eventId = await openEvent();
    const big = await paidInvoice(eventId, '99112233', 20);
    const small = await paidInvoice(eventId, '88112233', 3);
    const results = await Promise.all([
      callback(big),
      callback(small),
      callback(big),
    ]);
    expect(results.map((r) => r.status)).toEqual([204, 204, 204]);
    expect(await ticketsOf(big)).toHaveLength(20);
    expect(await ticketsOf(small)).toHaveLength(3);
    const numbers = (await prisma.ticket.findMany({ where: { eventId } })).map(
      (t) => t.number,
    );
    expect(numbers.sort((a, b) => a - b)).toEqual(
      Array.from({ length: 23 }, (_, i) => i + 1),
    );
    expect((await ticketsOf(big)).every((t) => t.eventId === eventId)).toBe(
      true,
    );
  });

  it('issues tickets when the expiry job sells a lapsed hold (late payment), none when not sold', async () => {
    const eventId = await openEvent();
    const byJob = await paidInvoice(eventId, '99112233', 2);
    await lapse(byJob);
    await app.get(HoldExpiry).settleLapsedHolds();
    expect(await ticketsOf(byJob)).toHaveLength(2);
    const open = await reservedOrder(eventId, '88112233', 2);
    await pay(open.token).expect(200);
    await callback(open.order.id).expect(502);
    const short = await paidInvoice(eventId, '77112233', 2);
    verifyMn.states.set(`inv-${short}`, {
      status: 'PAID',
      amount: 1,
      paidAt: new Date(),
    });
    await callback(short).expect(204);
    expect(await ticketsOf(open.order.id)).toHaveLength(0);
    expect(await ticketsOf(short)).toHaveLength(0);
  });

  it('shows each ticket on the paid order page with its own QR, none before (p4-view)', async () => {
    const eventId = await openEvent();
    const { token, order } = await reservedOrder(eventId, '99112233', 20);
    const before = await request(server)
      .get(`/v1/public/orders/${token}`)
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(before.body).toMatchObject({ data: { tickets: [] } });
    await pay(token).expect(200);
    verifyMn.states.set(`inv-${order.id}`, {
      status: 'PAID',
      amount: 20 * 50_000,
      paidAt: new Date(),
    });
    await callback(order.id).expect(204);
    const page = await request(server)
      .get(`/v1/public/orders/${token}`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(200);
    const { tickets } = bodyOf<{
      data: {
        tickets: { number: string; qrText: string; attendeeName: null }[];
      };
    }>(page).data;
    expect(tickets.map((t) => t.number)).toEqual(
      Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(4, '0')),
    );
    expect(new Set(tickets.map((t) => t.qrText)).size).toBe(20);
    expect(tickets[0]).toMatchObject({ attendeeName: null, usedAt: null });
    expect(tickets[0].qrText).toMatch(
      /^http:\/\/localhost:5173\/t\/[\w-]{44}$/,
    );
  });

  it('shows a guest only the ticket its link names, and 404 for a forged link (p4-view)', async () => {
    const eventId = await openEvent();
    const id = await paidInvoice(eventId, '99112233', 2);
    await callback(id).expect(204);
    const tickets = await ticketsOf(id);
    const guestToken = (ticketId: string) =>
      app.get(TicketLinks).token(ticketId);
    const guest = await request(server)
      .get(`/v1/public/tickets/${guestToken(tickets[1].id)}`)
      .expect(200);
    // Only this ticket: no id, buyer, order or sibling tickets.
    expect(guest.body).toEqual({
      data: {
        number: '0002',
        qrText: expect.stringMatching(/\/t\/[\w-]{44}$/) as unknown,
        attendeeName: null,
        usedAt: null,
        event: expect.objectContaining({ id: eventId }) as unknown,
      },
    });
    const real = guestToken(tickets[0].id);
    const forged =
      real.slice(0, 40) + (real[40] === 'A' ? 'B' : 'A') + real.slice(41);
    for (const bad of [forged, 'nope', 'x'.repeat(200)])
      await request(server).get(`/v1/public/tickets/${bad}`).expect(404);
  });

  it('lets the order link name and clear its own tickets only (p4-names)', async () => {
    const eventId = await openEvent();
    const { token, order } = await reservedOrder(eventId, '99112233', 2);
    await pay(token).expect(200);
    verifyMn.states.set(`inv-${order.id}`, {
      status: 'PAID',
      amount: 2 * 50_000,
      paidAt: new Date(),
    });
    await callback(order.id).expect(204);
    const otherId = await paidInvoice(eventId, '88112233', 1);
    await callback(otherId).expect(204);
    const [mine] = await ticketsOf(order.id);
    const [theirs] = await ticketsOf(otherId);
    const name = (ticketId: string, attendeeName: unknown, link = token) =>
      request(server)
        .put(`/v1/public/orders/${link}/tickets/${ticketId}/name`)
        .set('Authorization', `Bearer ${buyerToken}`)
        .send({ attendeeName });

    const named = await name(mine.id, '\t Сараа\n').expect(200);
    expect(named.body).toMatchObject({
      data: { id: mine.id, number: '0001', attendeeName: 'Сараа' },
    });
    const page = await request(server)
      .get(`/v1/public/orders/${token}`)
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(page.body).toMatchObject({
      data: { tickets: [{ attendeeName: 'Сараа' }, { attendeeName: null }] },
    });
    const guestToken = app.get(TicketLinks).token(mine.id);
    const guest = await request(server).get(`/v1/public/tickets/${guestToken}`);
    expect(guest.body).toMatchObject({ data: { attendeeName: 'Сараа' } });
    await name(mine.id, null).expect(200);
    expect((await ticketsOf(order.id))[0].attendeeName).toBeNull();

    // Another order's ticket, a guest's ticket link as the order link, a bad id: nothing to name.
    await name(theirs.id, 'Бат').expect(404);
    await name(mine.id, 'Бат', guestToken).expect(404);
    await name('nope', 'Бат').expect(404);
    expect((await ticketsOf(otherId))[0].attendeeName).toBeNull();

    for (const [bad, code] of [
      ['   ', 'required'],
      [undefined, 'required'],
      [5, 'required'],
      ['x'.repeat(101), 'too_long'],
      ['Са\u0000раа', 'invalid_format'],
      ['Са\nраа', 'invalid_format'],
    ] as const) {
      const res = await name(mine.id, bad);
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({
        errors: [{ field: 'attendeeName', code }],
      });
    }
  });

  it('shows the entry on the order page and fixes the name after it (p5-checkin)', async () => {
    const eventId = await openEvent();
    const { token, order } = await reservedOrder(eventId, '99112233', 1);
    await pay(token).expect(200);
    verifyMn.states.set(`inv-${order.id}`, {
      status: 'PAID',
      amount: 50_000,
      paidAt: new Date(),
    });
    await callback(order.id).expect(204);
    const [ticket] = await ticketsOf(order.id);
    // Doors open: the EVENT starts within the 6-hour gate window (D-37).
    const now = Date.now();
    await prisma.event.update({
      where: { id: eventId },
      data: {
        salesCloseAt: new Date(now + 60_000),
        startsAt: new Date(now + 2 * HOUR),
      },
    });
    const admin = await createStaff(prisma, 'admin');
    const { accessToken } = await signIn(server, admin.email);
    await request(server)
      .post(`/v1/events/${eventId}/check-ins`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        code: app.get(TicketLinks).qrText(ticket.id),
        scanId: randomUUID(),
      })
      .expect(200);

    const page = await request(server)
      .get(`/v1/public/orders/${token}`)
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(
      bodyOf<{ data: { tickets: { usedAt: string | null }[] } }>(page).data
        .tickets[0].usedAt,
    ).toMatch(/\+08:00$/);
    const rename = await request(server)
      .put(`/v1/public/orders/${token}/tickets/${ticket.id}/name`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ attendeeName: 'Сараа' });
    expect(rename.status).toBe(409);
    expect(rename.body).toMatchObject({ code: 'ticket_used' });
  });

  it('has no ticket to name before the order is paid (p4-names)', async () => {
    const { token } = await reservedOrder();
    await request(server)
      .put(
        `/v1/public/orders/${token}/tickets/00000000-0000-7000-8000-000000000000/name`,
      )
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ attendeeName: 'Сараа' })
      .expect(404);
  });
});
