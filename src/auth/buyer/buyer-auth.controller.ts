import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  BuyerAuth,
  CurrentBuyer,
  type BuyerPrincipal,
} from '../../platform/http/buyer-principal.js';
import { Public } from '../../platform/http/principal.js';
import { requireOnlineSales } from '../../platform/online-sales.js';
import { parseGoogleLogin, parseRefresh } from './buyer.dto.js';
import { BuyerAuthService } from './buyer-auth.service.js';
import { BuyerSessionsService } from './buyer-sessions.service.js';

@Controller('auth/buyer')
export class BuyerAuthController {
  constructor(
    private readonly auth: BuyerAuthService,
    private readonly sessions: BuyerSessionsService,
  ) {}

  @Public()
  @Post('google')
  @HttpCode(200)
  async google(@Body() body: unknown) {
    requireOnlineSales();
    const { idToken } = parseGoogleLogin(body);
    return { data: await this.auth.signInWithGoogle(idToken) };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body() body: unknown) {
    requireOnlineSales();
    return { data: await this.sessions.refresh(parseRefresh(body)) };
  }

  @BuyerAuth()
  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentBuyer() buyer: BuyerPrincipal) {
    await this.sessions.revoke(buyer.sessionId);
  }

  @BuyerAuth()
  @Get('me')
  async me(@CurrentBuyer() buyer: BuyerPrincipal) {
    return { data: await this.auth.profile(buyer.buyerId) };
  }
}
