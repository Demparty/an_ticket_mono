import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';

export interface BuyerPrincipal {
  buyerId: string;
  sessionId: string;
}

export type BuyerAuthenticatedRequest = Request & {
  buyerPrincipal?: BuyerPrincipal;
};

export const BUYER_AUTH = 'buyerAuth';
export const BuyerAuth = () => SetMetadata(BUYER_AUTH, true);

export const CurrentBuyer = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): BuyerPrincipal => {
    const principal = ctx
      .switchToHttp()
      .getRequest<BuyerAuthenticatedRequest>().buyerPrincipal;
    if (!principal) throw new Error('CurrentBuyer used without BuyerAuth');
    return principal;
  },
);
