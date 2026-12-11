import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';

export interface SoldOrder {
  id: string;
  eventId: string;
  quantity: number;
}

/** Tickets of paid orders (§4, D-33…D-35). */
@Injectable()
export class TicketsService {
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
