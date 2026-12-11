import { Injectable } from '@nestjs/common';
import type { Event, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { Problem } from '../../platform/problems/problem.js';
import {
  ulaanbaatarDate,
  ulaanbaatarIso,
} from '../../platform/time/ulaanbaatar.js';
import { ticketNumber } from '../../tickets/services/tickets.service.js';
import type { Dates, Paging } from '../dto/report-query.dto.js';
import {
  attendanceRate,
  periodOf,
  quantityCounts,
  salesSeries,
  type Bucket,
} from '../report-rules.js';

export interface OrderFilter {
  status?: 'reserved' | 'paid' | 'expired';
  search?: string;
}

const iso = (instant: Date | null) => instant && ulaanbaatarIso(instant);

/** A Prisma time filter for the days given: [from 00:00, the day after `to` 00:00). */
function within({ from, to }: Dates): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from && { gte: periodOf(from, from).start }),
    ...(to && { lt: periodOf(to, to).end }),
  };
}

/**
 * The admin's reports (§6, D-38): one reading of the order, ticket and payment tables that the screen and the
 * Excel file share, so their totals cannot differ. Read-only.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private async event(eventId: string): Promise<Event> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
    });
    if (!event) throw new Problem(404, 'not_found');
    return event;
  }

  async eventName(eventId: string) {
    return (await this.event(eventId)).name;
  }

  async report(
    eventId: string,
    dates: Dates,
    bucket: Bucket,
    now = new Date(),
  ) {
    const event = await this.event(eventId);
    const range = within(dates);
    const [sales, created, current, issued, attended, entries, mismatch] =
      await Promise.all([
        this.prisma.order.findMany({
          where: { eventId, status: 'paid', ...(range && { soldAt: range }) },
          select: { soldAt: true, quantity: true, amount: true },
        }),
        this.prisma.order.groupBy({
          by: ['status'],
          where: { eventId, ...(range && { createdAt: range }) },
          _count: { _all: true },
          _sum: { quantity: true },
        }),
        this.current(event, now),
        this.prisma.ticket.count({ where: { eventId } }),
        this.prisma.ticket.count({ where: { eventId, usedAt: { not: null } } }),
        this.prisma.ticket.count({
          where: { eventId, usedAt: range ?? { not: null } },
        }),
        this.prisma.payment.aggregate({
          where: { status: 'mismatch', order: { eventId } },
          _count: { _all: true },
          _sum: { paidAmount: true },
        }),
      ]);
    // A paid order always has soldAt (CHECK order_sold_at_when_paid); the type cannot say so.
    const sold = sales.flatMap((s) =>
      s.soldAt ? [{ ...s, soldAt: s.soldAt }] : [],
    );
    const span = periodOf(
      dates.from ?? ulaanbaatarDate(event.salesOpenAt),
      dates.to ?? ulaanbaatarDate(event.salesCloseAt),
    );
    const byStatus = (status: 'reserved' | 'paid' | 'expired') => {
      const row = created.find((r) => r.status === status);
      return {
        orders: row?._count._all ?? 0,
        tickets: row?._sum.quantity ?? 0,
      };
    };
    const statuses = {
      reserved: byStatus('reserved'),
      paid: byStatus('paid'),
      expired: byStatus('expired'),
    };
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
      orders: {
        orders: Object.values(statuses).reduce((n, s) => n + s.orders, 0),
        tickets: Object.values(statuses).reduce((n, s) => n + s.tickets, 0),
        byStatus: statuses,
      },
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
        payments: mismatch._count._all,
        amount: mismatch._sum.paidAmount ?? 0,
      },
    };
  }

  /** Seats now, whatever the filter (§6 «Одоогийн үлдэгдэл»). */
  private async current(event: Event, now: Date) {
    const [sold, held] = await Promise.all([
      this.prisma.order.aggregate({
        where: { eventId: event.id, status: 'paid' },
        _sum: { quantity: true },
      }),
      this.prisma.order.aggregate({
        where: {
          eventId: event.id,
          status: 'reserved',
          expiresAt: { gt: now },
        },
        _count: { _all: true },
        _sum: { quantity: true },
      }),
    ]);
    const soldSeats = sold._sum.quantity ?? 0;
    const heldSeats = held._sum.quantity ?? 0;
    return {
      capacity: event.capacity,
      sold: soldSeats,
      held: heldSeats,
      // A capacity lowered below the seats taken shows 0, not a negative number.
      available: Math.max(event.capacity - soldSeats - heldSeats, 0),
      pendingOrders: held._count._all,
    };
  }

  private orderWhere(
    eventId: string,
    dates: Dates,
    { status, search }: OrderFilter,
  ): Prisma.OrderWhereInput {
    const range = within(dates);
    return {
      eventId,
      ...(range && { createdAt: range }),
      ...(status && { status }),
      // Digits search the phone; anything else the e-mail, stored lower-cased.
      ...(search &&
        (/^\d+$/.test(search)
          ? { phone: { contains: search } }
          : { email: { contains: search.toLowerCase() } })),
    };
  }

  /** Every order of the EVENT for the admin, newest first, buyer contacts included (D-38). */
  async orders(
    eventId: string,
    dates: Dates,
    filter: OrderFilter,
    paging?: Paging,
  ) {
    await this.event(eventId);
    const where = this.orderWhere(eventId, dates, filter);
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(paging && {
          skip: (paging.page - 1) * paging.pageSize,
          take: paging.pageSize,
        }),
      }),
      this.prisma.order.count({ where }),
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

  /**
   * Tickets by number. `dates` filter by entry time (§6), so they list only attended tickets; `soldIn` instead
   * keeps the tickets of orders sold on those days (the Excel sheet, whose total is the report's sales).
   */
  async tickets(
    eventId: string,
    query: { entered?: Dates; soldIn?: Dates; attended?: boolean },
    paging?: Paging,
  ) {
    await this.event(eventId);
    const entered = query.entered && within(query.entered);
    const sold = query.soldIn && within(query.soldIn);
    const where: Prisma.TicketWhereInput = {
      eventId,
      ...(query.attended !== undefined && {
        usedAt: query.attended ? { not: null } : null,
      }),
      // An entry window and attended=false together match nothing, as they should.
      ...(entered && { AND: [{ usedAt: entered }] }),
      ...(sold && { order: { status: 'paid', soldAt: sold } }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.ticket.findMany({
        where,
        include: {
          usedBy: { select: { id: true, name: true } },
          order: { select: { id: true, lastName: true, firstName: true } },
        },
        orderBy: { number: 'asc' },
        ...(paging && {
          skip: (paging.page - 1) * paging.pageSize,
          take: paging.pageSize,
        }),
      }),
      this.prisma.ticket.count({ where }),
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

  /** Money in without tickets, still to resolve (§6: shown apart from revenue), with the buyer to call. */
  async unresolvedPayments(eventId: string) {
    const rows = await this.prisma.payment.findMany({
      where: { status: 'mismatch', order: { eventId } },
      include: { order: true },
      orderBy: { paidAt: 'asc' },
    });
    return rows.map((p) => ({
      invoiceId: p.invoiceId,
      amount: p.amount,
      paidAmount: p.paidAmount,
      paidAt: iso(p.paidAt),
      order: {
        id: p.order.id,
        lastName: p.order.lastName,
        firstName: p.order.firstName,
        phone: p.order.phone,
        email: p.order.email,
        status: p.order.status,
      },
    }));
  }
}
