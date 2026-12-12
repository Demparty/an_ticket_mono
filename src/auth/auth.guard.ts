import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  BUYER_AUTH,
  type BuyerAuthenticatedRequest,
} from '../platform/http/buyer-principal.js';
import {
  IS_PUBLIC,
  ROLES,
  type AuthenticatedRequest,
  type Role,
} from '../platform/http/principal.js';
import { Problem } from '../platform/problems/problem.js';
import { BuyerSessionsService } from './buyer/buyer-sessions.service.js';
import { SessionsService } from './services/sessions.service.js';

/** Global: every route needs a live session unless marked @Public(), and one of its @Roles() when it names any. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly buyerSessions: BuyerSessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets))
      return true;

    const [scheme, token] =
      context
        .switchToHttp()
        .getRequest<AuthenticatedRequest>()
        .headers.authorization?.split(' ') ?? [];
    const bearer = scheme === 'Bearer' && token ? token : null;

    if (this.reflector.getAllAndOverride<boolean>(BUYER_AUTH, targets)) {
      const request = context
        .switchToHttp()
        .getRequest<BuyerAuthenticatedRequest>();
      const buyer = bearer
        ? await this.buyerSessions.authenticate(bearer)
        : null;
      if (!buyer) throw new Problem(401, 'unauthenticated');
      request.buyerPrincipal = {
        buyerId: buyer.buyerId,
        sessionId: buyer.sessionId,
      };
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const principal = bearer ? await this.sessions.authenticate(bearer) : null;
    if (!principal) throw new Problem(401, 'unauthenticated');
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES,
      targets,
    );
    if (roles && !roles.includes(principal.role))
      throw new Problem(403, 'forbidden');
    request.principal = principal;
    return true;
  }
}
