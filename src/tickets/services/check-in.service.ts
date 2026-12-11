import { Injectable, Logger } from '@nestjs/common';
import { visibleTo } from '../../events/services/events.service.js';
import type { Ticket } from '../../generated/prisma/client.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import type { Principal } from '../../platform/http/principal.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';
import type { Scan } from '../dto/check-in.dto.js';
import { TicketLinks } from '../ticket-links.js';
import { ticketNumber } from './tickets.service.js';

/** The gate opens this long before the EVENT starts (D-37); an earlier test scan burns no ticket. */
const GATE_OPENS_BEFORE_MS = 6 * 60 * 60 * 1000;

const TITLES = {
  admitted: 'Нэвтрэхийг зөвшөөрөв',
  already_used: 'Өмнө ашигласан тасалбар',
  invalid: 'Танигдахгүй тасалбар',
  wrong_event: 'Өөр EVENT-ийн тасалбар',
  not_open: 'Шалгалт хараахан эхлээгүй',
} as const;

type CheckInResult = keyof typeof TITLES;

function outcome(result: CheckInResult, ticket?: Ticket) {
  return {
    result,
    title: TITLES[result],
    ticket: ticket
      ? {
          number: ticketNumber(ticket.number),
          attendeeName: ticket.attendeeName,
        }
      : null,
    usedAt: ticket?.usedAt ? ulaanbaatarIso(ticket.usedAt) : null,
  };
}

/** The gate (§5, D-36): one entry per ticket, decided by the server alone. */
@Injectable()
export class CheckInService {
  private readonly logger = new Logger(CheckInService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly links: TicketLinks,
  ) {}

  /**
   * A guarded claim (`used_at IS NULL`) admits one of any number of parallel scans; the rest read the first
   * entry back. Only a retry of that very scan by the same staff member gets `admitted` again.
   */
  async check(
    principal: Principal,
    eventId: string,
    scan: Scan,
    now = new Date(),
  ) {
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, ...visibleTo(principal) },
      select: { startsAt: true },
    });
    if (!event) throw new Problem(404, 'not_found');
    if (now.getTime() < event.startsAt.getTime() - GATE_OPENS_BEFORE_MS)
      return this.refuse('not_open', eventId, principal);

    const id = this.links.ticketIdOfScan(scan.code);
    const ticket = id
      ? await this.prisma.ticket.findUnique({ where: { id } })
      : null;
    if (!ticket) return this.refuse('invalid', eventId, principal);
    if (ticket.eventId !== eventId)
      return this.refuse('wrong_event', eventId, principal);

    const claim = await this.prisma.ticket.updateMany({
      where: { id: ticket.id, usedAt: null },
      data: {
        usedAt: now,
        usedById: principal.staffId,
        scanId: scan.scanId,
        updatedAt: now,
      },
    });
    const used = await this.prisma.ticket.findUniqueOrThrow({
      where: { id: ticket.id },
    });
    if (
      claim.count === 1 ||
      (used.scanId === scan.scanId && used.usedById === principal.staffId)
    )
      return outcome('admitted', used);
    this.logger.warn(
      `check-in already_used: event ${eventId}, ticket ${used.id}, staff ${principal.staffId}`,
    );
    return outcome('already_used', used);
  }

  /** Refused scans leave no row (D-36); the log names no token. */
  private refuse(result: CheckInResult, eventId: string, principal: Principal) {
    this.logger.warn(
      `check-in ${result}: event ${eventId}, staff ${principal.staffId}`,
    );
    return outcome(result);
  }
}
