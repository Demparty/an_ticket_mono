import { createHash } from 'node:crypto';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import {
  createStaff,
  createTestApp,
  resetDatabase,
  type TestApp,
} from './app.js';

/** A valid EVENT; each case overrides one field to break one rule. */
const event = {
  name: 'Шинэ жил 2027',
  startsAt: new Date('2026-12-31T12:00:00Z'),
  location: 'Төв цэнгэлдэх',
  capacity: 100,
  salesOpenAt: new Date('2026-12-01T00:00:00Z'),
  salesCloseAt: new Date('2026-12-30T00:00:00Z'),
};

describe('database rules (D-16)', () => {
  let app: TestApp;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(() => resetDatabase(prisma));
  afterAll(() => app.close());

  it('stores a valid EVENT with the defaults D-06 and D-07 name, under a uuidv7 id', async () => {
    const saved = await prisma.event.create({ data: event });
    expect(saved).toMatchObject({ buyerLimit: 20, price: 100_000 });
    expect(saved.id[14]).toBe('7');
  });

  it.each([
    ['event_buyer_limit_range', { capacity: 0, buyerLimit: 0 }],
    ['event_sales_window', { salesCloseAt: event.salesOpenAt }],
    ['event_buyer_limit_range', { buyerLimit: 0 }],
    ['event_buyer_limit_range', { capacity: 10, buyerLimit: 11 }],
    ['event_price_positive', { price: 0 }],
    ['event_name_present', { name: '  ' }],
    ['event_location_present', { location: '' }],
  ])('refuses an EVENT that breaks %s', async (constraint, change) => {
    await expect(
      prisma.event.create({ data: { ...event, ...change } }),
    ).rejects.toThrow(constraint);
  });

  it('refuses a capacity lowered below the buyer limit', async () => {
    const saved = await prisma.event.create({ data: event });
    await expect(
      prisma.event.update({ where: { id: saved.id }, data: { capacity: 19 } }),
    ).rejects.toThrow('event_buyer_limit_range');
  });

  it('keeps staff emails lower-case and unique', async () => {
    const staff = { name: 'Админ', role: 'admin', passwordHash: 'x' } as const;
    await prisma.staff.create({ data: { ...staff, email: 'admin@an.test' } });
    await expect(
      prisma.staff.create({ data: { ...staff, email: 'Other@an.test' } }),
    ).rejects.toThrow('staff_email_lower');
    await expect(
      prisma.staff.create({ data: { ...staff, email: 'admin@an.test' } }),
    ).rejects.toThrow(/Unique constraint/);
  });

  it('records a buyer limit change only when the limit actually changes', async () => {
    const saved = await prisma.event.create({ data: event });
    const admin = await prisma.staff.create({
      data: {
        email: 'a@an.test',
        name: 'Админ',
        role: 'admin',
        passwordHash: 'x',
      },
    });
    const change = { eventId: saved.id, changedById: admin.id, oldLimit: 20 };
    await prisma.eventBuyerLimitChange.create({
      data: { ...change, newLimit: 5 },
    });
    await expect(
      prisma.eventBuyerLimitChange.create({
        data: { ...change, newLimit: 20 },
      }),
    ).rejects.toThrow('event_buyer_limit_change_values');
    // The history outlives nothing: an EVENT that has some cannot be deleted.
    await expect(
      prisma.event.delete({ where: { id: saved.id } }),
    ).rejects.toThrow();
  });
});

describe('order rules (p2-schema)', () => {
  let app: TestApp;
  let prisma: PrismaService;
  let eventId: string;

  /** A valid order; each case overrides one field to break one rule. */
  const order = () => ({
    eventId,
    lastName: 'Бат',
    firstName: 'Дорж',
    email: 'bat@example.mn',
    phone: '99112233',
    quantity: 2,
    unitPrice: 100_000,
    amount: 200_000,
    expiresAt: new Date('2026-12-20T00:15:00Z'),
    tokenHash: createHash('sha256').update(String(Math.random())).digest('hex'),
    ipKey: createHash('sha256').update('127.0.0.1').digest('hex'),
  });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    eventId = (await prisma.event.create({ data: event })).id;
  });
  afterAll(() => app.close());

  it('stores a valid order as reserved', async () => {
    const saved = await prisma.order.create({ data: order() });
    expect(saved.status).toBe('reserved');
  });

  it.each([
    ['order_quantity_positive', { quantity: 0, amount: 0 }],
    ['order_unit_price_positive', { unitPrice: 0, amount: 0 }],
    ['order_amount_total', { amount: 199_999 }],
    ['order_phone_normalized', { phone: '+97699112233' }],
    ['order_phone_normalized', { phone: '9911223' }],
    ['order_email_lower', { email: 'Bat@example.mn' }],
    ['order_names_present', { firstName: ' ' }],
    [
      'order_amount_total',
      { quantity: 100_000, unitPrice: 100_000, amount: 1 },
    ],
    ['order_hold_after_creation', { expiresAt: new Date('2000-01-01') }],
    ['order_token_hash_hex', { tokenHash: 'raw-token' }],
    ['order_ip_key_hex', { ipKey: '127.0.0.1' }],
    ['order_sold_at_when_paid', { status: 'paid' as const }],
    ['order_sold_at_when_paid', { soldAt: new Date() }],
  ])('refuses an order that breaks %s', async (constraint, change) => {
    await expect(
      prisma.order.create({ data: { ...order(), ...change } }),
    ).rejects.toThrow(constraint);
  });

  it('keeps an EVENT with orders from being deleted', async () => {
    await prisma.order.create({ data: order() });
    await expect(
      prisma.event.delete({ where: { id: eventId } }),
    ).rejects.toThrow(/Foreign key|order_event_id_fkey/);
  });
});

describe('payment rules (p3-schema)', () => {
  let app: TestApp;
  let prisma: PrismaService;
  let orderId: string;

  /** A valid open invoice; each case overrides fields to break one rule. */
  const payment = () => ({
    orderId,
    invoiceId: `inv-${String(Math.random())}`,
    amount: 200_000,
    qrText: 'qr',
    qrImage: 'png',
    urls: [],
    invoiceExpiresAt: new Date('2026-12-21T00:00:00Z'),
  });
  const paid = { paidAmount: 200_000, paidAt: new Date() };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    const { id: eventId } = await prisma.event.create({ data: event });
    orderId = (
      await prisma.order.create({
        data: {
          eventId,
          lastName: 'Бат',
          firstName: 'Дорж',
          email: 'bat@example.mn',
          phone: '99112233',
          quantity: 2,
          unitPrice: 100_000,
          amount: 200_000,
          expiresAt: new Date('2026-12-20T00:15:00Z'),
          tokenHash: createHash('sha256').update('t').digest('hex'),
          ipKey: createHash('sha256').update('127.0.0.1').digest('hex'),
        },
      })
    ).id;
  });
  afterAll(() => app.close());
  const resetPayments = () => prisma.payment.deleteMany({ where: { orderId } });

  it('stores an open invoice and a confirmed one', async () => {
    const open = await prisma.payment.create({ data: payment() });
    expect(open.status).toBe('pending');
    await prisma.payment.update({
      where: { id: open.id },
      data: { status: 'paid', ...paid },
    });
  });

  it.each([
    ['payment_amount_positive', { amount: 0 }],
    ['payment_invoice_id_present', { invoiceId: ' ' }],
    ['payment_urls_array', { urls: {} }],
    ['payment_confirmed_fields', { paidAt: new Date() }],
    ['payment_confirmed_fields', { status: 'paid' as const }],
    [
      'payment_paid_amount_matches',
      { status: 'paid' as const, paidAmount: 1, paidAt: new Date() },
    ],
  ])('refuses a payment that breaks %s', async (constraint, change) => {
    await expect(
      prisma.payment.create({ data: { ...payment(), ...change } }),
    ).rejects.toThrow(constraint);
  });

  it('keeps a resolution whole: who, when and why, only on a resolved payment (D-24)', async () => {
    const admin = await createStaff(prisma, 'admin');
    const resolved = {
      status: 'refund_marked' as const,
      ...paid,
      resolvedById: admin.id,
      resolvedAt: new Date(),
      resolutionReason: 'Банкаар буцаав',
    };
    await prisma.payment.create({ data: { ...payment(), ...resolved } });
    await resetPayments();
    for (const change of [
      { resolutionReason: ' ' },
      { resolutionReason: null },
      { resolutionReason: 'x'.repeat(501) },
      { resolvedAt: null },
      { status: 'mismatch' as const },
    ])
      await expect(
        prisma.payment.create({
          data: { ...payment(), ...resolved, ...change },
        }),
      ).rejects.toThrow('payment_resolution_fields');
  });

  it('allows a mismatch with another amount, one invoice per order, and keeps the order', async () => {
    await prisma.payment.create({
      data: {
        ...payment(),
        status: 'mismatch',
        paidAmount: 1,
        paidAt: new Date(),
      },
    });
    await expect(prisma.payment.create({ data: payment() })).rejects.toThrow(
      /Unique constraint|order_id/,
    );
    await expect(
      prisma.order.delete({ where: { id: orderId } }),
    ).rejects.toThrow(/Foreign key|payment_order_id_fkey/);
  });
});

describe('ticket rules (p4-schema)', () => {
  let app: TestApp;
  let prisma: PrismaService;
  let eventId: string;
  let orderId: string;

  const newOrder = (forEvent: string, seed: string) =>
    prisma.order.create({
      data: {
        eventId: forEvent,
        lastName: 'Бат',
        firstName: 'Дорж',
        email: 'bat@example.mn',
        phone: '99112233',
        quantity: 2,
        unitPrice: 100_000,
        amount: 200_000,
        status: 'paid',
        soldAt: new Date('2026-12-20T00:10:00Z'),
        expiresAt: new Date('2026-12-20T00:15:00Z'),
        tokenHash: createHash('sha256').update(seed).digest('hex'),
        ipKey: createHash('sha256').update('127.0.0.1').digest('hex'),
      },
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    eventId = (await prisma.event.create({ data: event })).id;
    orderId = (await newOrder(eventId, 'a')).id;
  });
  afterAll(() => app.close());

  it('stores numbered tickets with and without an attendee', async () => {
    await prisma.ticket.createMany({
      data: [
        { orderId, eventId, number: 1 },
        { orderId, eventId, number: 2, attendeeName: 'Сараа' },
      ],
    });
    expect(await prisma.ticket.count()).toBe(2);
  });

  it.each([
    ['ticket_number_positive', { number: 0 }],
    ['ticket_attendee_name_present', { attendeeName: '' }],
    ['ticket_attendee_name_present', { attendeeName: ' Сараа' }],
    ['ticket_attendee_name_present', { attendeeName: 'Сараа\t' }],
    ['ticket_attendee_name_present', { attendeeName: '\n' }],
    ['ticket_attendee_name_present', { attendeeName: 'x'.repeat(101) }],
  ])('refuses a ticket that breaks %s', async (constraint, change) => {
    await expect(
      prisma.ticket.create({
        data: { orderId, eventId, number: 1, ...change },
      }),
    ).rejects.toThrow(constraint);
  });

  it('refuses a repeated number in one EVENT, but not across EVENTs', async () => {
    await prisma.ticket.create({ data: { orderId, eventId, number: 1 } });
    await expect(
      prisma.ticket.create({ data: { orderId, eventId, number: 1 } }),
    ).rejects.toThrow(/Unique constraint|event_id/);
    const other = (await prisma.event.create({ data: event })).id;
    const otherOrder = (await newOrder(other, 'b')).id;
    await prisma.ticket.create({
      data: { orderId: otherOrder, eventId: other, number: 1 },
    });
  });

  it('refuses a ticket without its order, in another EVENT than its order, and keeps the order', async () => {
    await expect(
      prisma.ticket.create({
        data: {
          orderId: '00000000-0000-7000-8000-000000000000',
          eventId,
          number: 1,
        },
      }),
    ).rejects.toThrow(/Foreign key|ticket_order_id_event_id_fkey/);
    const other = (await prisma.event.create({ data: event })).id;
    await expect(
      prisma.ticket.create({ data: { orderId, eventId: other, number: 1 } }),
    ).rejects.toThrow(/Foreign key|ticket_order_id_event_id_fkey/);
    await prisma.ticket.create({ data: { orderId, eventId, number: 1 } });
    await expect(
      prisma.order.delete({ where: { id: orderId } }),
    ).rejects.toThrow(/Foreign key|fkey/);
  });
});
