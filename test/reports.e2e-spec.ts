import { Logger } from '@nestjs/common';
import ExcelJS from 'exceljs';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { OrdersService } from '../src/orders/services/orders.service.js';
import { PrismaService } from '../src/platform/database/prisma.service.js';
import { ulaanbaatarDate } from '../src/platform/time/ulaanbaatar.js';
import { TicketLinks } from '../src/tickets/ticket-links.js';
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
let admin: string;
let adminId: string;
let ip = 0;

beforeAll(async () => {
  app = await createTestApp();
  server = app.getHttpServer();
  prisma = app.get(PrismaService);
});
beforeEach(async () => {
  await resetDatabase(prisma);
  buyerToken = '';
  const a = await createStaff(prisma, 'admin');
  adminId = a.id;
  admin = (await signIn(server, a.email)).accessToken;
});
afterAll(() => app.close());

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** On sale now, starting in 2 hours (so the gate is open), buyer limit 20, 100,000 ₮ (§6 example). */
async function event() {
  const now = Date.now();
  const created = await prisma.event.create({
    data: {
      name: 'Шинэ жил 2027',
      location: 'Төв цэнгэлдэх',
      capacity: 100,
      startsAt: new Date(now + 2 * HOUR),
      salesOpenAt: new Date(now - 3 * DAY),
      salesCloseAt: new Date(now + HOUR),
    },
  });
  return created.id;
}

let buyerToken = '';
async function buyerAuth() {
  buyerToken = (
    await signInBuyer(server, {
      sub: `buyer-${String(++ip)}`,
      email: `buyer${String(ip)}@example.mn`,
      name: 'Buyer',
    })
  ).accessToken;
}

async function order(eventId: string, quantity: number, phone = '99112233') {
  if (!buyerToken) await buyerAuth();
  const res = await request(server)
    .post(`/v1/public/events/${eventId}/orders`)
    .set('Authorization', `Bearer ${buyerToken}`)
    .set('X-Forwarded-For', `10.2.0.${String(++ip % 250)}`)
    .send({
      lastName: 'Бат',
      firstName: 'Дорж',
      email: `${phone}@example.mn`,
      phone,
      quantity,
    })
    .expect(201);
  return bodyOf<{ data: { order: { id: string } } }>(res).data.order.id;
}

/**
 * Paid the way every payment path pays: a confirmed payment, then markPaid in a transaction. Another amount
 * than invoiced is a manual issue (D-30).
 */
async function sell(orderId: string, paidAmount?: number) {
  const { amount } = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
  });
  const manual = paidAmount !== undefined && paidAmount !== amount;
  await prisma.payment.create({
    data: {
      orderId,
      invoiceId: `inv-${orderId}`,
      amount,
      status: manual ? 'issued_manually' : 'paid',
      paidAmount: paidAmount ?? amount,
      paidAt: new Date(),
      qrText: 'qr',
      qrImage: 'png',
      urls: [],
      invoiceExpiresAt: new Date(Date.now() + DAY),
      ...(manual && {
        resolvedById: adminId,
        resolvedAt: new Date(),
        resolutionReason: 'Гараар олгов',
      }),
    },
  });
  const sold = await prisma.$transaction((tx) =>
    app.get(OrdersService).markPaid(tx, orderId),
  );
  expect(sold).toBe(true);
}

const get = (path: string) =>
  request(server).get(`/v1${path}`).set('Authorization', `Bearer ${admin}`);

const scan = (eventId: string, ticketId: string) =>
  request(server)
    .post(`/v1/events/${eventId}/check-ins`)
    .set('Authorization', `Bearer ${admin}`)
    .send({ code: app.get(TicketLinks).qrText(ticketId), scanId: randomUUID() })
    .expect(200);

interface Report {
  filter: { from: string | null; to: string | null; bucket: string };
  sales: {
    orders: number;
    tickets: number;
    revenue: number;
    series: { start: string; tickets: number; revenue: number }[];
  };
  orders: {
    orders: number;
    tickets: number;
    byStatus: Record<string, { orders: number; tickets: number }>;
  };
  quantities: { quantity: number; orders: number }[];
  current: Record<string, number>;
  attendance: {
    issued: number;
    attended: number;
    notAttended: number;
    rate: number | null;
    entries: number;
  };
  reconciliation: { payments: number; amount: number };
}

async function report(eventId: string, query = '') {
  return bodyOf<{ data: Report }>(
    await get(`/events/${eventId}/report${query}`).expect(200),
  ).data;
}

describe('GET /events/{eventId}/report (p6-report)', () => {
  it('reports the §6 control example: 12 + 8 sold, one QR scanned twice', async () => {
    const eventId = await event();
    const twelve = await order(eventId, 12);
    const eight = await order(eventId, 8);
    await sell(twelve);
    await sell(eight);
    await order(eventId, 3, '88112233'); // still on hold
    const ticket = await prisma.ticket.findFirstOrThrow({
      where: { orderId: twelve },
    });
    for (let i = 0; i < 2; i++) await scan(eventId, ticket.id);

    const r = await report(eventId);
    expect(r.sales).toMatchObject({
      orders: 2,
      tickets: 20,
      revenue: 2_000_000,
    });
    expect(r.attendance).toEqual({
      issued: 20,
      attended: 1,
      notAttended: 19,
      rate: 5,
      entries: 1,
    });
    expect(r.orders).toMatchObject({
      orders: 3,
      tickets: 23,
      byStatus: {
        paid: { orders: 2, tickets: 20 },
        reserved: { orders: 1, tickets: 3 },
        expired: { orders: 0, tickets: 0 },
      },
    });
    expect(r.current).toEqual({
      capacity: 100,
      sold: 20,
      held: 3,
      available: 77,
      pendingOrders: 1,
    });
    expect(r.quantities).toHaveLength(20);
    expect(r.quantities.filter((q) => q.orders)).toEqual([
      { quantity: 8, orders: 1 },
      { quantity: 12, orders: 1 },
    ]);
    // Days of the sales window, today's bucket holding the sales.
    const today = ulaanbaatarDate(new Date());
    expect(r.sales.series.length).toBeGreaterThanOrEqual(4);
    expect(r.sales.series.find((p) => p.start.startsWith(today))).toMatchObject(
      { tickets: 20, revenue: 2_000_000 },
    );
    expect(r.filter).toMatchObject({ from: null, to: null, bucket: 'day' });
    expect(r.reconciliation).toEqual({ payments: 0, amount: 0 });
  });

  it('filters sales by sale day and orders by creation day, in Ulaanbaatar time', async () => {
    const eventId = await event();
    const old = await order(eventId, 12);
    await sell(old);
    await sell(await order(eventId, 8));
    const yesterday = new Date(Date.now() - DAY);
    await prisma.order.update({
      where: { id: old },
      data: { soldAt: yesterday, createdAt: yesterday },
    });
    const today = ulaanbaatarDate(new Date());

    const r = await report(eventId, `?from=${today}&to=${today}&bucket=hour`);
    expect(r.sales).toMatchObject({ orders: 1, tickets: 8, revenue: 800_000 });
    expect(r.sales.series).toHaveLength(24);
    expect(r.orders.orders).toBe(1);
    // Now-figures ignore the filter.
    expect(r.current.sold).toBe(20);
    expect(r.attendance.issued).toBe(20);

    for (const [query, field] of [
      ['?from=2026-02-30', 'from'],
      ['?to=yesterday', 'to'],
      ['?from=2026-12-20&to=2026-12-19', 'to'],
      ['?bucket=week', 'bucket'],
      ['?from=2026-12-20&from=2026-12-21', 'from'],
      ['?from=0001-01-01&to=9999-12-31', 'to'],
      ['?from=2026-01-01&to=2026-12-31&bucket=hour', 'to'],
    ] as const) {
      const res = await get(`/events/${eventId}/report${query}`);
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({ errors: [{ field }] });
    }
    await get(`/events/${randomUUID()}/report`).expect(404);
  });
});

describe('revenue (D-41)', () => {
  it('counts the money that came in, also for an order issued by hand at another amount', async () => {
    const eventId = await event();
    await sell(await order(eventId, 2));
    await sell(await order(eventId, 1, '88112233'), 90_000);
    const r = await report(eventId);
    expect(r.sales).toMatchObject({ orders: 2, tickets: 3, revenue: 290_000 });
    expect(r.sales.series.reduce((n, p) => n + p.revenue, 0)).toBe(290_000);
  });
});

describe('GET /events/{eventId}/orders and /tickets (p6-report)', () => {
  it('lists orders newest first with contacts, finds them by phone or e-mail, and pages', async () => {
    const eventId = await event();
    await order(eventId, 1, '99112233');
    await order(eventId, 2, '88112233');
    const third = await order(eventId, 3, '95112233');
    await sell(third);

    const all = await get(`/events/${eventId}/orders?pageSize=2`).expect(200);
    expect(all.body).toMatchObject({
      data: [
        { id: third, phone: '95112233', status: 'paid', quantity: 3 },
        { phone: '88112233', soldAt: null },
      ],
      meta: { total: 3, page: 1, pageSize: 2 },
    });
    const byPhone = await get(`/events/${eventId}/orders?search=8811`);
    expect(byPhone.body).toMatchObject({ meta: { total: 1 } });
    // Typed as people write it: spaces and the country code are dropped (D-19).
    const spaced = await get(
      `/events/${eventId}/orders?search=${encodeURIComponent('+976 8811 2233')}`,
    );
    expect(spaced.body).toMatchObject({ meta: { total: 1 } });
    const byEmail = await get(
      `/events/${eventId}/orders?search=95112233@EXAMPLE`,
    );
    expect(byEmail.body).toMatchObject({ data: [{ id: third }] });
    const paid = await get(`/events/${eventId}/orders?status=paid`);
    expect(paid.body).toMatchObject({ meta: { total: 1 } });
    for (const query of [
      '?page=0',
      '?pageSize=201',
      '?status=gone',
      '?search=%00',
    ])
      await get(`/events/${eventId}/orders${query}`).expect(422);
  });

  it('lists tickets by number with the entry and its checker', async () => {
    const eventId = await event();
    const id = await order(eventId, 3);
    await sell(id);
    const first = await prisma.ticket.findFirstOrThrow({
      where: { orderId: id },
      orderBy: { number: 'asc' },
    });
    await scan(eventId, first.id);

    const all = await get(`/events/${eventId}/tickets`).expect(200);
    expect(all.body).toMatchObject({
      data: [
        {
          number: '0001',
          checkedBy: { name: 'Админ' },
          order: { id, lastName: 'Бат' },
        },
        { number: '0002', usedAt: null, checkedBy: null },
        { number: '0003' },
      ],
      meta: { total: 3 },
    });
    const came = await get(`/events/${eventId}/tickets?attended=true`);
    expect(came.body).toMatchObject({ meta: { total: 1 } });
    const notYet = await get(`/events/${eventId}/tickets?attended=false`);
    expect(notYet.body).toMatchObject({ meta: { total: 2 } });
    const today = ulaanbaatarDate(new Date());
    const enteredToday = await get(
      `/events/${eventId}/tickets?from=${today}&to=${today}`,
    );
    expect(enteredToday.body).toMatchObject({ meta: { total: 1 } });
  });
});

describe('GET /events/{eventId}/report.xlsx (p6-excel)', () => {
  it('holds the report’s numbers for the same filter, in four sheets', async () => {
    const eventId = await event();
    await sell(await order(eventId, 12));
    await sell(await order(eventId, 8, '88112233'));
    await order(eventId, 2, '95112233');

    // Yesterday's sale falls outside a today-only filter: sheet and report must drop it alike.
    const old = await order(eventId, 4, '91112233');
    await sell(old);
    const yesterday = new Date(Date.now() - DAY);
    await prisma.order.update({
      where: { id: old },
      data: { soldAt: yesterday, createdAt: yesterday },
    });
    const orphanOrder = await order(eventId, 1, '90112233');
    await prisma.orphanPayment.create({
      data: {
        invoiceId: `inv-orphan-${orphanOrder}`,
        orderId: orphanOrder,
        paidAmount: 50_000,
        paidAt: new Date(),
      },
    });
    const today = ulaanbaatarDate(new Date());
    const log = vi.spyOn(Logger.prototype, 'log');
    for (const query of ['', `?from=${today}&to=${today}`])
      await expectWorkbookMatches(eventId, query);
    // Who took the buyers' contacts is on record (D-38), and the record holds none of them.
    const lines = log.mock.calls.map(([line]) => String(line));
    log.mockRestore();
    expect(lines).toContain(
      `report.xlsx: event ${eventId}, staff ${adminId}, from ${today}, to ${today}`,
    );
    expect(lines.join('\n')).not.toContain('@example.mn');
  });
});

async function expectWorkbookMatches(eventId: string, query: string) {
  const res = await get(`/events/${eventId}/report.xlsx${query}`)
    .buffer(true)
    .parse((r, done) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => {
        chunks.push(c);
      });
      r.on('end', () => {
        done(null, Buffer.concat(chunks));
      });
    })
    .expect(200);
  expect(res.headers['content-type']).toContain('spreadsheetml');
  expect(res.headers['content-disposition']).toContain('attachment');
  const file: unknown = res.body;
  if (!Buffer.isBuffer(file)) throw new Error('expected a file body');

  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Uint8Array.from(file).buffer);
  expect(book.worksheets.map((w) => w.name)).toEqual([
    'Хураангуй',
    'Захиалга',
    'Тасалбар',
    'Тулгалт',
  ]);
  const sheet = (name: string) => {
    const ws = book.getWorksheet(name);
    if (!ws) throw new Error(`no sheet ${name}`);
    return ws;
  };
  const cells = (name: string, column: number) => {
    const values: unknown[] = [];
    sheet(name).eachRow((row, n) => {
      if (n > 1) values.push(row.getCell(column).value);
    });
    return values;
  };
  const r = await report(eventId, query);
  const labels = cells('Хураангуй', 1);
  const values = cells('Хураангуй', 2);
  const summary = (label: string) => values[labels.indexOf(label)];
  expect(summary('Борлуулсан тасалбар')).toBe(r.sales.tickets);
  expect(summary('Борлуулалтын орлого, ₮')).toBe(r.sales.revenue);
  expect(summary('Ирц, %')).toBe(0);
  expect(cells('Захиалга', 1)).toHaveLength(r.orders.orders);
  expect(cells('Тасалбар', 1)).toHaveLength(r.sales.tickets);
  expect(cells('Тулгалт', 1)).toHaveLength(r.reconciliation.payments);
  const amounts = cells('Захиалга', 7).map(Number);
  const created = await get(
    `/events/${eventId}/orders${query}${query ? '&' : '?'}pageSize=200`,
  );
  const expected = bodyOf<{ data: { amount: number }[] }>(created).data;
  expect(amounts.reduce((a, b) => a + b, 0)).toBe(
    expected.reduce((n, o) => n + o.amount, 0),
  );
}
