import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import { sha256 } from '../../platform/crypto/sha256.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import type { Principal } from '../../platform/http/principal.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';
import { AccessTokens } from '../access-token.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A session left unused this long ends; every refresh restarts the clock. */
const REFRESH_TTL_MS = 7 * DAY_MS;
/** A session ends this long after sign-in however often it refreshes. */
const SESSION_MAX_MS = 30 * DAY_MS;

export interface TokenPair {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

type Db = PrismaService | Prisma.TransactionClient;

/** Staff sessions (D-17): a short access token plus a one-time refresh token kept only as its hash. */
@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: AccessTokens,
  ) {}

  /**
   * Opens a session for a staff member who just proved their password, and drops their dead ones (revoked or
   * past the hard end) with their refresh tokens: a token of a dead session is refused either way.
   */
  async start(staffId: string): Promise<TokenPair> {
    return this.prisma.$transaction(async (tx) => {
      await tx.staffSession.deleteMany({
        where: {
          staffId,
          OR: [
            { revokedAt: { not: null } },
            { absoluteExpiresAt: { lte: new Date() } },
          ],
        },
      });
      const session = await tx.staffSession.create({
        data: {
          staffId,
          absoluteExpiresAt: new Date(Date.now() + SESSION_MAX_MS),
        },
      });
      return this.issue(tx, staffId, session);
    });
  }

  /**
   * Trades a refresh token for a new pair. A token that comes back after it was used means it leaked,
   * so the whole session ends: the thief and the owner both have to sign in again.
   */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const hash = sha256(refreshToken);
    const row = await this.prisma.refreshToken.findUnique({
      where: { hash },
      include: { session: { include: { staff: true } } },
    });
    if (!row) throw invalidRefreshToken();
    // Claim and reissue commit together: a failed issue leaves the token usable.
    const pair = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      // The claim is the conditional update: of two requests with one token, exactly one wins.
      const claimed = await tx.refreshToken.updateMany({
        where: { hash, usedAt: null },
        data: { usedAt: now },
      });
      if (claimed.count === 0) return null;
      const { session } = row;
      if (row.expiresAt <= now || !isLive(session, now))
        throw invalidRefreshToken();
      // Past its expiry a used token is refused anyway, so its row no longer guards against reuse.
      await tx.refreshToken.deleteMany({
        where: { sessionId: session.id, expiresAt: { lte: now } },
      });
      return this.issue(tx, session.staffId, session);
    });
    if (pair) return pair;
    await this.revoke(row.sessionId);
    throw invalidRefreshToken();
  }

  /** Ends one session; its refresh tokens stop working at once. */
  async revoke(sessionId: string): Promise<void> {
    await this.prisma.staffSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Ends every open session of a staff member except `keep`, inside the caller's transaction. */
  async revokeAll(tx: Db, staffId: string, keep?: string): Promise<void> {
    await tx.staffSession.updateMany({
      where: {
        staffId,
        revokedAt: null,
        ...(keep ? { id: { not: keep } } : {}),
      },
      data: { revokedAt: new Date() },
    });
  }

  /** The caller behind a bearer token, or null: the session and staff are read fresh, so a revoke or disable bites at once. */
  async authenticate(accessToken: string): Promise<Principal | null> {
    const claims = this.tokens.verify(accessToken);
    if (!claims || claims.kind !== 'staff') return null;
    const session = await this.prisma.staffSession.findUnique({
      where: { id: claims.sid },
      include: { staff: true },
    });
    if (
      !session ||
      session.staffId !== claims.sub ||
      !isLive(session, new Date())
    )
      return null;
    return {
      staffId: session.staffId,
      sessionId: session.id,
      role: session.staff.role,
    };
  }

  private async issue(
    db: Db,
    staffId: string,
    session: { id: string; absoluteExpiresAt: Date },
  ): Promise<TokenPair> {
    const refreshToken = randomBytes(32).toString('base64url');
    const refreshTokenExpiresAt = new Date(
      Math.min(
        Date.now() + REFRESH_TTL_MS,
        session.absoluteExpiresAt.getTime(),
      ),
    );
    await db.refreshToken.create({
      data: {
        hash: sha256(refreshToken),
        sessionId: session.id,
        expiresAt: refreshTokenExpiresAt,
      },
    });
    const access = this.tokens.issue({ sub: staffId, sid: session.id });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: ulaanbaatarIso(access.expiresAt),
      refreshToken,
      refreshTokenExpiresAt: ulaanbaatarIso(refreshTokenExpiresAt),
    };
  }
}

/** Open, inside its hard end, and its staff member still enabled. */
function isLive(
  session: {
    revokedAt: Date | null;
    absoluteExpiresAt: Date;
    staff: { disabledAt: Date | null };
  },
  now: Date,
) {
  return (
    !session.revokedAt &&
    session.absoluteExpiresAt > now &&
    !session.staff.disabledAt
  );
}

const invalidRefreshToken = () => new Problem(401, 'invalid_refresh_token');
