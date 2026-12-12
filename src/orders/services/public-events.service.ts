import { Injectable } from '@nestjs/common';
import type { Event } from '../../generated/prisma/client.js';
import { seatsTaken } from '../../events/services/seats.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { onlineSalesEnabled } from '../../platform/online-sales.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';

/** What a buyer sees of an EVENT (D-23): no capacity, history or assignments. */
function publicView(event: Event, taken: number, now: Date) {
  return {
    id: event.id,
    name: event.name,
    startsAt: ulaanbaatarIso(event.startsAt),
    location: event.location,
    price: event.price,
    buyerLimit: event.buyerLimit,
    availableSeats: Math.max(0, event.capacity - taken),
    salesOpenAt: ulaanbaatarIso(event.salesOpenAt),
    salesCloseAt: ulaanbaatarIso(event.salesCloseAt),
    salesOpen:
      onlineSalesEnabled() &&
      event.salesOpenAt <= now &&
      now < event.salesCloseAt,
  };
}

/** EVENTs a buyer can see: those not yet started. */
@Injectable()
export class PublicEventsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const now = new Date();
    const events = await this.prisma.event.findMany({
      where: { startsAt: { gt: now } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
    const taken = await seatsTaken(
      this.prisma,
      events.map((e) => e.id),
      now,
    );
    return events.map((e) => publicView(e, taken.get(e.id) ?? 0, now));
  }

  async get(eventId: string) {
    const now = new Date();
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, startsAt: { gt: now } },
    });
    if (!event) throw new Problem(404, 'not_found');
    const taken = await seatsTaken(this.prisma, [event.id], now);
    return publicView(event, taken.get(event.id) ?? 0, now);
  }
}
