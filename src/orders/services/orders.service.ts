import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Event, Order, Prisma } from '../../generated/prisma/client.js';
import { sha256 } from '../../platform/crypto/sha256.js';
import { IpKeys } from '../../platform/http/client-ip.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { MAX_INTEGER } from '../../platform/input/body.js';
import { requireOnlineSales } from '../../platform/online-sales.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';
import type { OrderInput } from '../dto/order.dto.js';
import { lockEvent } from '../../events/services/events.service.js';
import { TicketsService } from '../../tickets/services/tickets.service.js';
import { seatCounts } from '../../events/services/seats.js';
import {
  checkHold,
  HOLD_MS,
  latePaymentFits,
  seatsFit,
  maskEmail,
  maskPhone,
} from '../order-rules.js';

/** Tokens are 43 characters; anything far longer names no order. */
const MAX_TOKEN_LENGTH = 128;
const IP_WINDOW_MS = 10 * 60 * 1000;
const IP_MAX_ORDERS = 5;

type TicketView = Awaited<ReturnType<TicketsService['forOrder']>>[number];

/** An order as its private link shows it (D-23): contact details masked; its tickets once paid. */
function orderView(order: Order & { event: Event }, tickets: TicketView[]) {
  return {
    id: order.id,
    event: {
      id: order.event.id,
      name: order.event.name,
      startsAt: ulaanbaatarIso(order.event.startsAt),
      location: order.event.location,
    },
    buyer: {
      lastName: order.lastName,
      firstName: order.firstName,
      phone: maskPhone(order.phone),
      email: maskEmail(order.email),
    },
    quantity: order.quantity,
    unitPrice: order.unitPrice,
    amount: order.amount,
    status: order.status,
    expiresAt: ulaanbaatarIso(order.expiresAt),
    createdAt: ulaanbaatarIso(order.createdAt),
    tickets,
  };
}

/** Buyers holding seats (§2) and reading their order through its private link. */
@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tickets: TicketsService,
    private readonly ipKeys: IpKeys,
  ) {}

  /**
   * Holds the whole quantity for 15 minutes or nothing. The EVENT row is locked so concurrent orders count each
   * other's seats and limit. ponytail: one lock per EVENT serialises its orders; fine for one venue's sale.
   */
  async create(
    eventId: string,
    input: OrderInput,
    ip: string,
    buyerId: string,
  ) {
    requireOnlineSales();
    const ipKey = this.ipKeys.key(ip);
    const token = randomBytes(32).toString('base64url');
    const order = await this.prisma.$transaction(async (tx) => {
      await checkIpLimit(tx, ipKey);
      const event = await lockEvent(tx, eventId);
      const now = new Date();
      checkHold({
        now,
        salesOpenAt: event.salesOpenAt,
        salesCloseAt: event.salesCloseAt,
        capacity: event.capacity,
        buyerLimit: event.buyerLimit,
        seatsTaken: await heldSeats(tx, eventId, now),
        buyerTaken: await heldSeats(tx, eventId, now, input.phone),
        quantity: input.quantity,
      });
      await checkIpHolds(
        tx,
        { eventId, ipKey, now, quantity: input.quantity },
        event.buyerLimit,
      );
      const amount = input.quantity * event.price;
      if (amount > MAX_INTEGER)
        throw Problem.field('quantity', 'out_of_range', {
          min: 1,
          max: Math.floor(MAX_INTEGER / event.price),
        });
      return tx.order.create({
        data: {
          ...input,
          eventId,
          buyerId,
          unitPrice: event.price,
          amount,
          expiresAt: new Date(now.getTime() + HOLD_MS),
          tokenHash: sha256(token),
          ipKey,
        },
        include: { event: true },
      });
    });
    return { token, order: orderView(order, []) };
  }

  /**
   * Sells a paid order inside the payment's transaction (§7): a running hold already owns its seats; a lapsed
   * one gets them only if seats and the buyer's limit still allow (D-26); `checkBuyerLimit: false` asks for
   * seats only (D-30). Sold → its tickets are issued in the same transaction (D-33). False → not sold, the
   * order is left as it is.
   */
  async markPaid(
    tx: Prisma.TransactionClient,
    orderId: string,
    { checkBuyerLimit = true } = {},
  ) {
    const { eventId } = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { eventId: true },
    });
    // Read under the EVENT lock, so a parallel order or expiry counts this one.
    const event = await lockEvent(tx, eventId);
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    const now = new Date();
    if (order.status === 'paid') return false;
    const holding = order.status === 'reserved' && order.expiresAt > now;
    if (!holding) {
      const seats = {
        quantity: order.quantity,
        capacity: event.capacity,
        seatsTaken: await heldSeats(tx, eventId, now),
      };
      const fits = checkBuyerLimit
        ? latePaymentFits({
            ...seats,
            buyerLimit: event.buyerLimit,
            buyerTaken: await heldSeats(tx, eventId, now, order.phone),
          })
        : seatsFit(seats);
      if (!fits) return false;
    }
    // Guarded against a paid order. The expiry job flips a lapsed hold to expired without the EVENT lock;
    // neither holds seats, so the seat check above covers both.
    const sold = await tx.order.updateMany({
      where: { id: orderId, status: { in: ['reserved', 'expired'] } },
      data: { status: 'paid', soldAt: now },
    });
    if (sold.count !== 1) return false;
    // Still under the EVENT lock, in the paying transaction (D-33).
    await this.tickets.issue(tx, order);
    return true;
  }

  /** Reserved orders whose hold ran out, for the expiry job (§7): a page by id, after `afterId` when given. */
  lapsedHolds(now: Date, take: number, afterId?: string) {
    return this.prisma.order.findMany({
      where: {
        status: 'reserved',
        expiresAt: { lte: now },
        ...(afterId ? { id: { gt: afterId } } : {}),
      },
      orderBy: { id: 'asc' },
      take,
      select: { id: true },
    });
  }

  /** reserved → expired once the hold ran out; frees its seats and limit. No-op if already settled. */
  async expire(orderId: string, now: Date) {
    await this.prisma.order.updateMany({
      where: { id: orderId, status: 'reserved', expiresAt: { lte: now } },
      data: { status: 'expired' },
    });
  }

  async listMine(buyerId: string) {
    const orders = await this.prisma.order.findMany({
      where: { buyerId },
      include: { event: true },
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(
      orders.map(async (order) =>
        orderView(order, await this.tickets.forOrder(order.id)),
      ),
    );
  }

  /** 404 for any token that names no order; the token is never logged or stored. */
  async getByToken(token: string, buyerId: string) {
    const order = await this.findByToken(token, buyerId);
    return orderView(order, await this.tickets.forOrder(order.id));
  }

  /** The order behind a private link, or 404. */
  async findByToken(token: string, buyerId: string) {
    if (token.length > MAX_TOKEN_LENGTH) throw new Problem(404, 'not_found');
    const order = await this.prisma.order.findUnique({
      where: { tokenHash: sha256(token), buyerId },
      include: { event: true },
    });
    if (!order) throw new Problem(404, 'not_found');
    return order;
  }
}

/** Seats paid or under a valid hold in the EVENT, or only this phone's when given. */
async function heldSeats(
  tx: Prisma.TransactionClient,
  eventId: string,
  now: Date,
  phone?: string,
) {
  const counts = await seatCounts(tx, { eventId, phone }, now);
  return counts.reduce((sum, row) => sum + row.seats, 0);
}

/**
 * D-42: one address block's running holds in an EVENT stay within one buyer's limit, so fresh phone numbers from
 * one address cannot hold the hall. Paid orders do not count: they are sales, not holds. 429 until its first
 * hold ends.
 */
async function checkIpHolds(
  tx: Prisma.TransactionClient,
  hold: { eventId: string; ipKey: string; now: Date; quantity: number },
  buyerLimit: number,
) {
  const { _sum, _min } = await tx.order.aggregate({
    where: {
      eventId: hold.eventId,
      ipKey: hold.ipKey,
      status: 'reserved',
      expiresAt: { gt: hold.now },
    },
    _sum: { quantity: true },
    _min: { expiresAt: true },
  });
  if ((_sum.quantity ?? 0) + hold.quantity <= buyerLimit || !_min.expiresAt)
    return;
  throw Problem.rateLimited(_min.expiresAt.getTime(), hold.now.getTime());
}

/**
 * D-22: 5 orders per IP in 10 minutes. The advisory lock on the IP key makes a parallel burst from one address
 * count each other's orders.
 */
async function checkIpLimit(tx: Prisma.TransactionClient, ipKey: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ipKey}))`;
  const now = Date.now();
  const recent = await tx.order.findMany({
    where: { ipKey, createdAt: { gt: new Date(now - IP_WINDOW_MS) } },
    orderBy: { createdAt: 'asc' },
    select: { createdAt: true },
  });
  if (recent.length < IP_MAX_ORDERS) return;
  const oldest = recent[recent.length - IP_MAX_ORDERS].createdAt.getTime();
  throw Problem.rateLimited(oldest + IP_WINDOW_MS, now);
}
