import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { IpKeys } from '../../platform/http/client-ip.js';
import { Problem } from '../../platform/problems/problem.js';
import { sha256 } from '../../platform/crypto/sha256.js';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
/** D-42: one address may fail this often across all emails in a window, so it cannot lock out every admin. */
const MAX_IP_FAILURES = 20;

/**
 * Five failed password checks for one email within 15 minutes pause that email for 15 minutes from the fifth;
 * twenty from one address block within 15 minutes pause that address until the oldest leaves the window
 * (429 with Retry-After). Keyed by hashes, so the table holds no addresses.
 * ponytail: check-then-record, so a burst of parallel guesses can slip a few past the limit; take a row lock per key if that matters.
 */
@Injectable()
export class LoginThrottle {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ipKeys: IpKeys,
  ) {}

  /** Throws 429 when `email` or `ip` is paused. */
  async check(email: string, ip: string): Promise<void> {
    const now = Date.now();
    await this.checkIp(this.ipKeys.key(ip), now);
    // Five failures inside one window, the last of them less than a window ago, all fit in two windows.
    const recent = await this.prisma.loginFailure.findMany({
      where: {
        emailKey: sha256(email),
        failedAt: { gt: new Date(now - 2 * WINDOW_MS) },
      },
      orderBy: { failedAt: 'desc' },
      take: MAX_FAILURES,
      select: { failedAt: true },
    });
    if (recent.length < MAX_FAILURES) return;
    const fifth = recent[0].failedAt.getTime();
    const first = recent[MAX_FAILURES - 1].failedAt.getTime();
    const pausedUntil = fifth + WINDOW_MS;
    if (fifth - first > WINDOW_MS || pausedUntil <= now) return;
    throw Problem.rateLimited(Math.ceil((pausedUntil - now) / 1000));
  }

  async recordFailure(email: string, ip: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.loginFailure.deleteMany({
        where: { failedAt: { lte: new Date(now.getTime() - 2 * WINDOW_MS) } },
      }),
      this.prisma.loginFailure.create({
        data: {
          emailKey: sha256(email),
          ipKey: this.ipKeys.key(ip),
          failedAt: now,
        },
      }),
    ]);
  }

  async clear(email: string): Promise<void> {
    await this.prisma.loginFailure.deleteMany({
      where: { emailKey: sha256(email) },
    });
  }

  private async checkIp(ipKey: string, now: number): Promise<void> {
    const recent = await this.prisma.loginFailure.findMany({
      where: { ipKey, failedAt: { gt: new Date(now - WINDOW_MS) } },
      orderBy: { failedAt: 'desc' },
      take: MAX_IP_FAILURES,
      select: { failedAt: true },
    });
    if (recent.length < MAX_IP_FAILURES) return;
    const oldest = recent[MAX_IP_FAILURES - 1].failedAt.getTime();
    throw Problem.rateLimited(
      Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000)),
    );
  }
}
