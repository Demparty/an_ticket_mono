import { Injectable } from '@nestjs/common';
import type { Prisma, Ticket } from '../../generated/prisma/client.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';
import { TicketLinks } from '../ticket-links.js';

/** Tokens are 44 characters; anything far longer names no ticket. */
const MAX_TOKEN_LENGTH = 128;

export interface SoldOrder {
  id: string;
  eventId: string;
  quantity: number;
}

/** 7 → 0007 (D-34); past 9999 the number simply grows. */
export const ticketNumber = (n: number) => String(n).padStart(4, '0');

/** Tickets of paid orders (§4, D-33…D-35). */
@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly links: TicketLinks,
  ) {}

  /** A ticket as its owner's order page shows it. */
  private view(ticket: Ticket) {
    return {
      id: ticket.id,
      number: ticketNumber(ticket.number),
      qrText: this.links.qrText(ticket.id),
      attendeeName: ticket.attendeeName,
      usedAt: ticket.usedAt && ulaanbaatarIso(ticket.usedAt),
    };
  }

  /** The order page's tickets, by number; none before the order is paid. */
  async forOrder(orderId: string) {
    const tickets = await this.prisma.ticket.findMany({
      where: { orderId },
      orderBy: { number: 'asc' },
    });
    return tickets.map((t) => this.view(t));
  }

  /**
   * Names or clears one ticket's attendee (D-31), only a ticket of this order: any other id is 404, so an order
   * link cannot touch another order's tickets. After the first entry the name is fixed: 409 `ticket_used`.
   */
  async setAttendeeName(
    orderId: string,
    ticketId: string,
    attendeeName: string | null,
  ) {
    const named = await this.prisma.ticket.updateMany({
      where: { id: ticketId, orderId, usedAt: null },
      data: { attendeeName, updatedAt: new Date() },
    });
    if (named.count === 0) {
      const ticket = await this.prisma.ticket.findFirst({
        where: { id: ticketId, orderId },
      });
      throw ticket
        ? new Problem(409, 'ticket_used')
        : new Problem(404, 'not_found');
    }
    return this.view(
      await this.prisma.ticket.findUniqueOrThrow({ where: { id: ticketId } }),
    );
  }

  /** The guest page: this one ticket and its EVENT, nothing of the buyer or the order's other tickets. */
  async getByToken(token: string) {
    const id =
      token.length > MAX_TOKEN_LENGTH ? null : this.links.ticketIdOf(token);
    const ticket = id
      ? await this.prisma.ticket.findUnique({
          where: { id },
          include: { event: true },
        })
      : null;
    if (!ticket) throw new Problem(404, 'not_found');
    const { number, qrText, attendeeName, usedAt } = this.view(ticket);
    return {
      number,
      qrText,
      attendeeName,
      usedAt,
      event: {
        id: ticket.event.id,
        name: ticket.event.name,
        startsAt: ulaanbaatarIso(ticket.event.startsAt),
        location: ticket.event.location,
      },
    };
  }
  /**
   * One ticket per seat, numbered after the EVENT's last (D-34), inside the caller's paying transaction (D-33).
   * Call only through `orders.markPaid`: it holds the EVENT row lock, so parallel sales never take the same
   * numbers; the unique (event_id, number) index turns a missed lock into an error, not a duplicate.
   */
  async issue(tx: Prisma.TransactionClient, order: SoldOrder) {
    const last = await tx.ticket.aggregate({
      where: { eventId: order.eventId },
      _max: { number: true },
    });
    const first = (last._max.number ?? 0) + 1;
    await tx.ticket.createMany({
      data: Array.from({ length: order.quantity }, (_, i) => ({
        orderId: order.id,
        eventId: order.eventId,
        number: first + i,
      })),
    });
  }
}
