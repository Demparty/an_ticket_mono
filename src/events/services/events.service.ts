import { Injectable } from '@nestjs/common';
import { Prisma, type Event } from '../../generated/prisma/client.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import type { Principal } from '../../platform/http/principal.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';
import { checkEventRules, DEFAULT_BUYER_LIMIT } from '../event-rules.js';
import { seatsTaken } from './seats.js';

export interface NewEvent {
  name: string;
  location: string;
  startsAt: Date;
  capacity: number;
  salesOpenAt: Date;
  salesCloseAt: Date;
  buyerLimit?: number;
  price?: number;
}

export type EventPatch = Partial<NewEvent>;

/** An EVENT as the API shows it, times in Ulaanbaatar wall time. */
export function eventView(event: Event) {
  return {
    id: event.id,
    name: event.name,
    startsAt: ulaanbaatarIso(event.startsAt),
    location: event.location,
    capacity: event.capacity,
    salesOpenAt: ulaanbaatarIso(event.salesOpenAt),
    salesCloseAt: ulaanbaatarIso(event.salesCloseAt),
    buyerLimit: event.buyerLimit,
    price: event.price,
    createdAt: ulaanbaatarIso(event.createdAt),
    updatedAt: ulaanbaatarIso(event.updatedAt),
  };
}

/** A checker sees only the EVENTs they are assigned to; an admin sees all. */
export function visibleTo(principal: Principal): Prisma.EventWhereInput {
  return principal.role === 'admin'
    ? {}
    : { assignments: { some: { staffId: principal.staffId } } };
}

/** EVENT settings and their buyer-limit history (§8.8). */
@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(principal: Principal) {
    const events = await this.prisma.event.findMany({
      where: visibleTo(principal),
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
    return events.map(eventView);
  }

  /** 404 for an EVENT the caller may not see, so a checker learns nothing about other EVENTs. */
  async get(principal: Principal, eventId: string) {
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, ...visibleTo(principal) },
    });
    if (!event) throw new Problem(404, 'not_found');
    return eventView(event);
  }

  async create(input: NewEvent) {
    const buyerLimit = input.buyerLimit ?? DEFAULT_BUYER_LIMIT;
    checkEventRules({ ...input, buyerLimit }, input.buyerLimit !== undefined);
    const event = await this.prisma.event.create({
      data: { ...input, buyerLimit },
    });
    return eventView(event);
  }

  /**
   * Checks the rules on the values after the change, with the row locked so two admins cannot each pass the check
   * and together break it. A buyer-limit change is recorded in the same transaction (§8.8).
   */
  async update(actorId: string, eventId: string, patch: EventPatch) {
    const event = await this.prisma.$transaction(async (tx) => {
      const current = await lockEvent(tx, eventId);
      checkEventRules(
        {
          startsAt: patch.startsAt ?? current.startsAt,
          capacity: patch.capacity ?? current.capacity,
          salesOpenAt: patch.salesOpenAt ?? current.salesOpenAt,
          salesCloseAt: patch.salesCloseAt ?? current.salesCloseAt,
          buyerLimit: patch.buyerLimit ?? current.buyerLimit,
        },
        patch.buyerLimit !== undefined,
      );
      if (patch.capacity !== undefined) {
        const taken =
          (await seatsTaken(tx, [eventId], new Date())).get(eventId) ?? 0;
        // §2.1: seats already sold or held stay theirs.
        if (patch.capacity < taken)
          throw Problem.field('capacity', 'out_of_range', { min: taken });
      }
      // Prisma leaves a field alone when its value is undefined.
      const updated = await tx.event.update({
        where: { id: eventId },
        data: patch,
      });
      if (updated.buyerLimit !== current.buyerLimit)
        await tx.eventBuyerLimitChange.create({
          data: {
            eventId,
            changedById: actorId,
            oldLimit: current.buyerLimit,
            newLimit: updated.buyerLimit,
          },
        });
      return updated;
    });
    return eventView(event);
  }

  /** Assignments go with the EVENT; orders or limit history keep it from being deleted (409 event_in_use). */
  async delete(eventId: string) {
    try {
      await this.prisma.event.delete({ where: { id: eventId } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') throw new Problem(404, 'not_found');
        if (error.code === 'P2003')
          throw new Problem(409, 'event_in_use', null, [], { cause: error });
      }
      throw error;
    }
  }

  async buyerLimitChanges(eventId: string) {
    await this.find(eventId);
    const changes = await this.prisma.eventBuyerLimitChange.findMany({
      where: { eventId },
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
      include: { changedBy: { select: { id: true, name: true } } },
    });
    return changes.map((change) => ({
      id: change.id,
      oldLimit: change.oldLimit,
      newLimit: change.newLimit,
      changedAt: ulaanbaatarIso(change.changedAt),
      changedBy: change.changedBy,
    }));
  }

  async find(eventId: string) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
    });
    if (!event) throw new Problem(404, 'not_found');
    return event;
  }
}

/** Locks the EVENT row for the transaction, so writes that count against it run one at a time. */
export async function lockEvent(tx: Prisma.TransactionClient, eventId: string) {
  await tx.$queryRaw`SELECT id FROM "event" WHERE id = ${eventId}::uuid FOR UPDATE`;
  const event = await tx.event.findUnique({ where: { id: eventId } });
  if (!event) throw new Problem(404, 'not_found');
  return event;
}
