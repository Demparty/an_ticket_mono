import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type Staff,
  type StaffRole,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';
import { hashPassword } from '../password.js';
import { SessionsService } from './sessions.service.js';

/** Staff as the API shows them; the password hash never leaves this file. */
function staffView(staff: Staff) {
  return {
    id: staff.id,
    email: staff.email,
    name: staff.name,
    role: staff.role,
    disabled: staff.disabledAt !== null,
    createdAt: ulaanbaatarIso(staff.createdAt),
  };
}

export interface NewStaff {
  email: string;
  name: string;
  role: StaffRole;
  password: string;
}

export interface StaffPatch {
  name?: string;
  role?: StaffRole;
  disabled?: boolean;
}

/** Admins managing staff accounts (D-17). */
@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
  ) {}

  async get(staffId: string) {
    return staffView(await this.find(staffId));
  }

  async list() {
    const staff = await this.prisma.staff.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return staff.map(staffView);
  }

  async create(input: NewStaff) {
    const { password, ...fields } = input;
    try {
      const staff = await this.prisma.staff.create({
        data: { ...fields, passwordHash: await hashPassword(password) },
      });
      return staffView(staff);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new Problem(409, 'duplicate', null, [
          { field: 'email', code: 'duplicate' },
        ]);
      throw error;
    }
  }

  /**
   * An admin may not disable or demote themselves, nor the last other active admin (409 `last_admin`), so the
   * system never loses its last way in.
   */
  async update(actorId: string, targetId: string, patch: StaffPatch) {
    const staff = await this.find(targetId);
    const staffId = staff.id;
    if (
      staffId === actorId &&
      (patch.disabled === true || patch.role === 'checker')
    )
      throw new Problem(409, 'own_account');
    const disabledAt =
      patch.disabled === undefined
        ? undefined
        : patch.disabled
          ? (staff.disabledAt ?? new Date())
          : null;
    const updated = await this.prisma.$transaction(async (tx) => {
      // Two admins demoting each other at once: the locks (in id order, so no deadlock) make the second see the
      // first. Whether the target is an active admin is read under the lock, not before it.
      if (patch.disabled === true || patch.role === 'checker') {
        const admins = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "staff" WHERE role = 'admin' AND disabled_at IS NULL ORDER BY id FOR UPDATE`;
        if (
          admins.some((a) => a.id === staffId) &&
          !admins.some((a) => a.id !== staffId)
        )
          throw new Problem(409, 'last_admin');
      }
      if (patch.disabled) await this.sessions.revokeAll(tx, staffId);
      return tx.staff.update({
        where: { id: staffId },
        data: { name: patch.name, role: patch.role, disabledAt },
      });
    });
    return staffView(updated);
  }

  /** The way back from a forgotten password; every session of that staff member ends. */
  async setPassword(staffId: string, password: string) {
    await this.find(staffId);
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.staff.update({ where: { id: staffId }, data: { passwordHash } });
      await this.sessions.revokeAll(tx, staffId);
    });
  }

  private async find(staffId: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id: staffId },
    });
    if (!staff) throw new Problem(404, 'not_found');
    return staff;
  }
}
