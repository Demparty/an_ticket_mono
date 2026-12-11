import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { Problem } from '../../platform/problems/problem.js';
import { sha256 } from '../../platform/crypto/sha256.js';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

/**
 * Five failed password checks for one email within 15 minutes pause that email for 15 minutes from the fifth
 * (429 with Retry-After). Keyed by the email's hash, so the table holds no addresses.
 * ponytail: check-then-record, so a burst of parallel guesses can slip a few past the limit; take a row lock per key if that matters.
 */
@Injectable()
export class LoginThrottle {
  constructor(private readonly prisma: PrismaService) {}

  /** Throws 429 when `email` is paused. */
  async check(email: string): Promise<void> {
    const now = Date.now();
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

  async recordFailure(email: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.loginFailure.deleteMany({
        where: { failedAt: { lte: new Date(now.getTime() - 2 * WINDOW_MS) } },
      }),
      this.prisma.loginFailure.create({
        data: { emailKey: sha256(email), failedAt: now },
      }),
    ]);
  }

  async clear(email: string): Promise<void> {
    await this.prisma.loginFailure.deleteMany({
      where: { emailKey: sha256(email) },
    });
  }
}
