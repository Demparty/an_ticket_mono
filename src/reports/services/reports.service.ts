import { Injectable } from '@nestjs/common';
import { seatCounts } from '../../events/services/seats.js';
import {
  Prisma,
  type Event,
  type OrderStatus,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { Problem } from '../../platform/problems/problem.js';
import {
  ulaanbaatarDate,
  ulaanbaatarIso,
  ulaanbaatarMidnight,
} from '../../platform/time/ulaanbaatar.js';
import { ticketNumber } from '../../tickets/ticket-number.js';
import type { Dates, Paging } from '../dto/report-query.dto.js';
import {
  attendanceRate,
  periodOf,
  quantityCounts,
  salesSeries,
  seriesFits,
  type Bucket,
} from '../report-rules.js';

type Db = Prisma.TransactionClient;

interface OrderFilter {
  status?: OrderStatus;
  search?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const iso = (instant: Date | null) => instant && ulaanbaatarIso(instant);

/** A Prisma time filter for the days given: [from 00:00, the day after `to` 00:00), Ulaanbaatar time. */
function within({ from, to }: Dates): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from && { gte: ulaanbaatarMidnight(from) }),
    ...(to && { lt: new Date(ulaanbaatarMidnight(to).getTime() + DAY_MS) }),
  };
}

/** Digits search the phone as stored (D-19: no spaces, no +976); anything else the lower-cased e-mail. */
function searchWhere(search: string): Prisma.OrderWhereInput {
  const digits = search
    .replace(/[\s\-.()]/g, '')
    .replace(/^\+?976(?=\d{8}$)/, '');
  return /^\d+$/.test(digits)
    ? { phone: { contains: digits } }
    : { email: { contains: search.toLowerCase() } };
}

const page = (paging?: Paging) =>
  paging && {
    skip: (paging.page - 1) * paging.pageSize,
    take: paging.pageSize,
  };

/**
 * The admin's reports (§6, D-38): one reading of the order, ticket and payment tables. Each answer reads one
 * snapshot (REPEATABLE READ), so its totals agree with each other and the Excel file with its own summary.
 * Read-only.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private snapshot<T>(read: (db: Db) => Promise<T>) {
    return this.prisma.$transaction(read, {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  async report(
    eventId: string,
    dates: Dates,
    bucket: Bucket,
    now = new Date(),
  ) {
    return this.snapshot(async (db) =>
      this.readReport(db, await loadEvent(db, eventId), dates, bucket, now),
    );
  }

  async orders(
    eventId: string,
    dates: Dates,
    filter: OrderFilter,
    paging: Paging,
  ) {
    return this.snapshot(async (db) => {
      await loadEvent(db, eventId);
      return readOrders(db, eventId, dates, filter, paging);
    });
  }

  /** Tickets by number; `dates` filter by entry time (§6), so with dates only attended tickets are listed. */
  async tickets(
    eventId: string,
    { dates, attended }: { dates: Dates; attended?: boolean },
    paging: Paging,
  ) {
    return this.snapshot(async (db) => {
      await loadEvent(db, eventId);
      const entered = within(dates);
      return readTickets(
        db,
        {
          eventId,
          ...(attended !== undefined && {
            usedAt: attended ? { not: null } : null,
          }),
          // An entry window with attended=false matches nothing, as it should.
          ...(entered && { AND: [{ usedAt: entered }] }),
        },
        paging,
      );
    });
  }

  /**
   * Everything the Excel file holds, from one snapshot: the report (day buckets), the orders created on those
   * days, the tickets of the orders sold on them (so the sheet's count is the report's sales), unresolved money.
   */
  async workbook(eventId: string, dates: Dates, now = new Date()) {
    return this.snapshot(async (db) => {
      const event = await loadEvent(db, eventId);
      const sold = within(dates);
      return {
        eventName: event.name,
        report: await this.readReport(db, event, dates, 'day', now),
        orders: (await readOrders(db, eventId, dates, {})).data,
        tickets: (
          await readTickets(db, {
            eventId,
            order: { status: 'paid', ...(sold && { soldAt: sold }) },
          })
        ).data,
        payments: await readUnresolvedPayments(db, eventId),
      };
    });
  }

  private async readReport(
    db: Db,
    event: Event,
    dates: Dates,
    bucket: Bucket,
    now: Date,
  ) {
    const eventId = event.id;
    const span = periodOf(
      dates.from ?? ulaanbaatarDate(event.salesOpenAt),
      dates.to ?? ulaanbaatarDate(event.salesCloseAt),
    );
    if (!seriesFits(span, bucket)) throw Problem.field('to', 'out_of_range');
    const range = within(dates);
    const [
      sales,
      created,
      current,
      issued,
      attended,
      entries,
      mismatch,
      orphan,
    ] = await Promise.all([
      db.order.findMany({
        where: { eventId, status: 'paid', ...(range && { soldAt: range }) },
        select: {
          soldAt: true,
          quantity: true,
          payment: { select: { paidAmount: true } },
        },
      }),
      db.order.groupBy({
        by: ['status'],
        where: { eventId, ...(range && { createdAt: range }) },
        _count: { _all: true },
        _sum: { quantity: true },
      }),
      readCurrent(db, event, now),
      db.ticket.count({ where: { eventId } }),
      db.ticket.count({ where: { eventId, usedAt: { not: null } } }),
      db.ticket.count({ where: { eventId, usedAt: range ?? { not: null } } }),
      db.payment.aggregate({
        where: { status: 'mismatch', order: { eventId } },
        _count: { _all: true },
        _sum: { paidAmount: true },
      }),
      db.orphanPayment.aggregate({
        where: { order: { eventId } },
        _count: { _all: true },
        _sum: { paidAmount: true },
      }),
    ]);
    // A paid order always has soldAt (CHECK order_sold_at_when_paid); the type cannot say so.
    // Revenue is the money that came in (D-41): a manual issue may hold another amount than invoiced. Every paid
    // path sells through a confirmed payment, so paidAmount is there.
    const sold = sales.flatMap(({ soldAt, quantity, payment }) =>
      soldAt ? [{ soldAt, quantity, amount: payment?.paidAmount ?? 0 }] : [],
    );
    if (!seriesFits(span, bucket, sold))
      throw Problem.field('to', 'out_of_range');
    const count = (status: OrderStatus) => {
      const row = created.find((r) => r.status === status);
      return {
        orders: row?._count._all ?? 0,
        tickets: row?._sum.quantity ?? 0,
      };
    };
    const byStatus = {
      reserved: count('reserved'),
      paid: count('paid'),
      expired: count('expired'),
    };
    const total = (key: 'orders' | 'tickets') =>
      Object.values(byStatus).reduce((n, s) => n + s[key], 0);
    return {
      filter: {
        from: dates.from ?? null,
        to: dates.to ?? null,
        bucket,
        timeZone: 'Asia/Ulaanbaatar',
      },
      sales: {
        orders: sold.length,
        tickets: sold.reduce((n, s) => n + s.quantity, 0),
        revenue: sold.reduce((n, s) => n + s.amount, 0),
        series: salesSeries(sold, bucket, span).map((p) => ({
          ...p,
          start: ulaanbaatarIso(p.start),
        })),
      },
      orders: { orders: total('orders'), tickets: total('tickets'), byStatus },
      quantities: quantityCounts(
        sold.map((s) => s.quantity),
        event.buyerLimit,
      ),
      current,
      attendance: {
        issued,
        attended,
        notAttended: issued - attended,
        rate: attendanceRate(attended, issued),
        entries,
      },
      reconciliation: {
        payments: mismatch._count._all + orphan._count._all,
        amount: (mismatch._sum.paidAmount ?? 0) + (orphan._sum.paidAmount ?? 0),
      },
    };
  }
}

async function loadEvent(db: Db, eventId: string): Promise<Event> {
  const event = await db.event.findUnique({ where: { id: eventId } });
  if (!event) throw new Problem(404, 'not_found');
  return event;
}

/** Seats now, whatever the filter (§6 «Одоогийн үлдэгдэл»). */
async function readCurrent(db: Db, event: Event, now: Date) {
  const counts = await seatCounts(db, { eventId: event.id }, now);
  const soldSeats = counts.find((row) => row.status === 'paid')?.seats ?? 0;
  const held = counts.find((row) => row.status === 'reserved');
  const heldSeats = held?.seats ?? 0;
  return {
    capacity: event.capacity,
    sold: soldSeats,
    held: heldSeats,
    // A capacity lowered below the seats taken shows 0, not a negative number.
    available: Math.max(event.capacity - soldSeats - heldSeats, 0),
    pendingOrders: held?.orders ?? 0,
  };
}

/** Orders newest first, buyer contacts included (admin only, D-38). */
async function readOrders(
  db: Db,
  eventId: string,
  dates: Dates,
  { status, search }: OrderFilter,
  paging?: Paging,
) {
  const range = within(dates);
  const where: Prisma.OrderWhereInput = {
    eventId,
    ...(range && { createdAt: range }),
    ...(status && { status }),
    ...(search && searchWhere(search)),
  };
  const [rows, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...page(paging),
    }),
    db.order.count({ where }),
  ]);
  return {
    total,
    data: rows.map((o) => ({
      id: o.id,
      lastName: o.lastName,
      firstName: o.firstName,
      phone: o.phone,
      email: o.email,
      quantity: o.quantity,
      amount: o.amount,
      status: o.status,
      createdAt: ulaanbaatarIso(o.createdAt),
      expiresAt: ulaanbaatarIso(o.expiresAt),
      soldAt: iso(o.soldAt),
    })),
  };
}

async function readTickets(
  db: Db,
  where: Prisma.TicketWhereInput,
  paging?: Paging,
) {
  const [rows, total] = await Promise.all([
    db.ticket.findMany({
      where,
      include: {
        usedBy: { select: { id: true, name: true } },
        order: { select: { id: true, lastName: true, firstName: true } },
      },
      orderBy: { number: 'asc' },
      ...page(paging),
    }),
    db.ticket.count({ where }),
  ]);
  return {
    total,
    data: rows.map((t) => ({
      id: t.id,
      number: ticketNumber(t.number),
      attendeeName: t.attendeeName,
      usedAt: iso(t.usedAt),
      checkedBy: t.usedBy,
      order: t.order,
    })),
  };
}

/** Money in without tickets, still to resolve (§6: apart from revenue), with the buyer to call. */
async function readUnresolvedPayments(db: Db, eventId: string) {
  const [payments, orphans] = await Promise.all([
    db.payment.findMany({
      where: { status: 'mismatch', order: { eventId } },
      include: { order: true },
    }),
    db.orphanPayment.findMany({
      where: { order: { eventId } },
      include: { order: true },
    }),
  ]);
  const rows = [
    ...payments.map((p) => ({ ...p, status: 'mismatch' as const })),
    ...orphans.map((p) => ({
      ...p,
      status: 'orphan' as const,
      amount: p.order.amount,
    })),
  ];
  return rows
    .sort((a, b) => (a.paidAt?.getTime() ?? 0) - (b.paidAt?.getTime() ?? 0))
    .map((p) => ({
      status: p.status,
      invoiceId: p.invoiceId,
      amount: p.amount,
      paidAmount: p.paidAmount,
      paidAt: iso(p.paidAt),
      order: {
        lastName: p.order.lastName,
        firstName: p.order.firstName,
        phone: p.order.phone,
        email: p.order.email,
      },
    }));
}
