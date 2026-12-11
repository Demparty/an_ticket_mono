import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { clientIp } from '../../platform/http/client-ip.js';
import {
  CurrentPrincipal,
  Public,
  type Principal,
} from '../../platform/http/principal.js';
import {
  parseLogin,
  parsePasswordChange,
  parseRefresh,
} from '../dto/auth.dto.js';
import { AuthService } from '../services/auth.service.js';
import { SessionsService } from '../services/sessions.service.js';
import { StaffService } from '../services/staff.service.js';

// Token responses ride on the global Cache-Control: no-store (app.setup.ts).
@Controller()
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly staff: StaffService,
  ) {}

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() request: Request) {
    const { email, password } = parseLogin(body);
    return {
      data: await this.auth.login(email, password, clientIp(request)),
    };
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(@Body() body: unknown) {
    return {
      data: await this.sessions.refresh(parseRefresh(body)),
    };
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(@CurrentPrincipal() principal: Principal) {
    await this.sessions.revoke(principal.sessionId);
  }

  @Post('auth/password/change')
  @HttpCode(204)
  async changePassword(
    @CurrentPrincipal() principal: Principal,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    const { currentPassword, newPassword } = parsePasswordChange(body);
    await this.auth.changePassword(
      principal,
      currentPassword,
      newPassword,
      clientIp(request),
    );
  }

  @Get('me')
  async me(@CurrentPrincipal() principal: Principal) {
    return { data: await this.staff.get(principal.staffId) };
  }
}
