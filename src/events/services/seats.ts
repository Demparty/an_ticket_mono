import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../platform/database/prisma.service.js';

type Db = PrismaService | Prisma.TransactionClient;

/** Orders that hold seats now: paid, or reserved with the hold still running (§7). */
export function seatHolding(now: Date): Prisma.OrderWhereInput {
  return {
    OR: [{ status: 'paid' }, { status: 'reserved', expiresAt: { gt: now } }],
  };
}

/** Seats taken in each EVENT, by paid orders and valid holds. */
export async function seatsTaken(db: Db, eventIds: string[], now: Date) {
  const rows = await db.order.groupBy({
    by: ['eventId'],
    where: { eventId: { in: eventIds }, ...seatHolding(now) },
    _sum: { quantity: true },
  });
  return new Map(rows.map((row) => [row.eventId, row._sum.quantity ?? 0]));
}
