import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  IS_PUBLIC,
  ROLES,
  type AuthenticatedRequest,
  type Role,
} from '../platform/http/principal.js';
import { Problem } from '../platform/problems/problem.js';
import { SessionsService } from './services/sessions.service.js';

/** Global: every route needs a live session unless marked @Public(), and one of its @Roles() when it names any. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets))
      return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    const principal =
      scheme === 'Bearer' && token
        ? await this.sessions.authenticate(token)
        : null;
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
