import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';
import { EventsService } from './events.service.js';

/** Which checkers may scan which EVENT. */
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  async list(eventId: string) {
    await this.events.find(eventId);
    const rows = await this.prisma.eventAssignment.findMany({
      where: { eventId },
      include: { staff: { select: { name: true, email: true } } },
      orderBy: [{ staff: { name: 'asc' } }, { staffId: 'asc' }],
    });
    return rows.map((row) => ({
      staffId: row.staffId,
      name: row.staff.name,
      email: row.staff.email,
      assignedAt: ulaanbaatarIso(row.assignedAt),
    }));
  }

  /** Idempotent; only a checker can be assigned (an admin already sees every EVENT). */
  async assign(eventId: string, staffId: string) {
    await this.events.find(eventId);
    const staff = await this.findStaff(staffId);
    if (staff.role !== 'checker') throw Problem.field('staffId', 'not_checker');
    try {
      await this.prisma.eventAssignment.createMany({
        data: [{ eventId, staffId }],
        skipDuplicates: true,
      });
    } catch (error) {
      // The EVENT or the staff member was deleted since the checks above.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      )
        throw new Problem(404, 'not_found', null, [], { cause: error });
      throw error;
    }
  }

  /** Idempotent: 204 whether or not the assignment existed. */
  async unassign(eventId: string, staffId: string) {
    await this.events.find(eventId);
    await this.findStaff(staffId);
    await this.prisma.eventAssignment.deleteMany({
      where: { eventId, staffId },
    });
  }

  private async findStaff(staffId: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id: staffId },
      select: { role: true },
    });
    if (!staff) throw new Problem(404, 'not_found');
    return staff;
  }
}
