import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../platform/database/prisma.service.js';

type Db = PrismaService | Prisma.TransactionClient;

/** Orders that hold seats now: paid, or reserved with the hold still running (§7). */
function seatHolding(now: Date): Prisma.OrderWhereInput {
  return {
    OR: [{ status: 'paid' }, { status: 'reserved', expiresAt: { gt: now } }],
  };
}

/** Seats taken in each EVENT, by paid orders and valid holds. */
export async function seatsTaken(db: Db, eventIds: string[], now: Date) {
  const totals = new Map<string, number>();
  for (const row of await seatCounts(db, { eventId: { in: eventIds } }, now))
    totals.set(row.eventId, (totals.get(row.eventId) ?? 0) + row.seats);
  return totals;
}

/** Paid and active reserved quantities, separately when a caller needs the breakdown. */
export async function seatCounts(
  db: Db,
  scope: Pick<Prisma.OrderWhereInput, 'eventId' | 'phone'>,
  now: Date,
) {
  const rows = await db.order.groupBy({
    by: ['eventId', 'status'],
    where: { ...scope, ...seatHolding(now) },
    _sum: { quantity: true },
    _count: { _all: true },
  });
  return rows.map((row) => ({
    eventId: row.eventId,
    status: row.status,
    seats: row._sum.quantity ?? 0,
    orders: row._count._all,
  }));
}
