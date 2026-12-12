import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import { sha256 } from '../../platform/crypto/sha256.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import type { BuyerPrincipal } from '../../platform/http/buyer-principal.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';
import { AccessTokens } from '../access-token.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_MAX_MS = 30 * DAY_MS; // D-46

export interface BuyerTokenPair {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

type Db = PrismaService | Prisma.TransactionClient;

@Injectable()
export class BuyerSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: AccessTokens,
  ) {}

  async start(buyerId: string): Promise<BuyerTokenPair> {
    return this.prisma.$transaction(async (tx) => {
      await tx.buyerSession.deleteMany({
        where: {
          buyerId,
          OR: [
            { revokedAt: { not: null } },
            { absoluteExpiresAt: { lte: new Date() } },
          ],
        },
      });
      const session = await tx.buyerSession.create({
        data: {
          buyerId,
          absoluteExpiresAt: new Date(Date.now() + SESSION_MAX_MS),
        },
      });
      return this.issue(tx, buyerId, session);
    });
  }

  async refresh(refreshToken: string): Promise<BuyerTokenPair> {
    const hash = sha256(refreshToken);
    const row = await this.prisma.buyerRefreshToken.findUnique({
      where: { hash },
      include: { session: true },
    });
    if (!row) throw invalidRefreshToken();
    const pair = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimed = await tx.buyerRefreshToken.updateMany({
        where: { hash, usedAt: null },
        data: { usedAt: now },
      });
      if (claimed.count === 0) return null;
      const { session } = row;
      if (row.expiresAt <= now || !isLive(session, now))
        throw invalidRefreshToken();
      return this.issue(tx, session.buyerId, session);
    });
    if (pair) return pair;
    await this.revoke(row.sessionId);
    throw invalidRefreshToken();
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.buyerSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async authenticate(accessToken: string): Promise<BuyerPrincipal | null> {
    const claims = this.tokens.verify(accessToken);
    if (!claims || claims.kind !== 'buyer') return null;
    const session = await this.prisma.buyerSession.findUnique({
      where: { id: claims.sid },
    });
    if (
      !session ||
      session.buyerId !== claims.sub ||
      !isLive(session, new Date())
    )
      return null;
    return { buyerId: session.buyerId, sessionId: session.id };
  }

  private async issue(
    db: Db,
    buyerId: string,
    session: { id: string; absoluteExpiresAt: Date },
  ): Promise<BuyerTokenPair> {
    const refreshToken = randomBytes(32).toString('base64url');
    const refreshTokenExpiresAt = session.absoluteExpiresAt;
    await db.buyerRefreshToken.create({
      data: {
        hash: sha256(refreshToken),
        sessionId: session.id,
        expiresAt: refreshTokenExpiresAt,
      },
    });
    const access = this.tokens.issue({
      sub: buyerId,
      sid: session.id,
      kind: 'buyer',
    });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: ulaanbaatarIso(access.expiresAt),
      refreshToken,
      refreshTokenExpiresAt: ulaanbaatarIso(refreshTokenExpiresAt),
    };
  }
}

function isLive(
  session: { revokedAt: Date | null; absoluteExpiresAt: Date },
  now: Date,
) {
  return !session.revokedAt && session.absoluteExpiresAt > now;
}

const invalidRefreshToken = () => new Problem(401, 'invalid_refresh_token');
