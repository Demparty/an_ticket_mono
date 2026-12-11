import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';

/** The roles x-permission names in openapi.yaml (D-13). */
export const STAFF_ROLES = ['admin', 'checker'] as const;
export type Role = (typeof STAFF_ROLES)[number];

/** The signed-in caller, set by the auth guard on every non-public route; the role is read fresh per request. */
export interface Principal {
  staffId: string;
  sessionId: string;
  role: Role;
}

export type AuthenticatedRequest = Request & { principal?: Principal };

export const IS_PUBLIC = 'isPublic';
/** Opens a route to callers without a session (x-permission: null). Every other route requires one. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'roles';
/** The roles allowed on a route, as its x-permission lists them; without it any signed-in staff may call. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Principal => {
    const principal = ctx
      .switchToHttp()
      .getRequest<AuthenticatedRequest>().principal;
    if (!principal) throw new Error('CurrentPrincipal used on a public route');
    return principal;
  },
);
