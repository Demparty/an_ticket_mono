import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../platform/database/prisma.service.js';
import type { Principal } from '../../platform/http/principal.js';
import { Problem } from '../../platform/problems/problem.js';
import { hashPassword, verifyPassword } from '../password.js';
import { LoginThrottle } from './login-throttle.service.js';
import { SessionsService, type TokenPair } from './sessions.service.js';

/** Sign-in and a staff member changing their own password. */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly throttle: LoginThrottle,
  ) {}

  /** Unknown email, wrong password and disabled staff all answer the same 401, so no account is revealed. */
  async login(email: string, password: string, ip: string): Promise<TokenPair> {
    await this.throttle.check(email, ip);
    const staff = await this.prisma.staff.findUnique({ where: { email } });
    const matches = await verifyPassword(password, staff?.passwordHash ?? null);
    if (!matches) await this.throttle.recordFailure(email, ip);
    if (!matches || !staff || staff.disabledAt)
      throw new Problem(401, 'invalid_credentials');
    await this.throttle.clear(email);
    return this.sessions.start(staff.id);
  }

  /** Keeps the caller's session and ends every other one. A wrong current password counts as a failed sign-in. */
  async changePassword(
    principal: Principal,
    currentPassword: string,
    newPassword: string,
    ip: string,
  ): Promise<void> {
    const staff = await this.prisma.staff.findUniqueOrThrow({
      where: { id: principal.staffId },
    });
    await this.throttle.check(staff.email, ip);
    if (!(await verifyPassword(currentPassword, staff.passwordHash))) {
      await this.throttle.recordFailure(staff.email, ip);
      throw Problem.field('currentPassword', 'incorrect');
    }
    if (newPassword === currentPassword)
      throw Problem.field('newPassword', 'unchanged');
    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.staff.update({
        where: { id: staff.id },
        data: { passwordHash },
      });
      await this.sessions.revokeAll(tx, staff.id, principal.sessionId);
    });
  }
}
