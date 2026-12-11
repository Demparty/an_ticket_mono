import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccessTokens } from './access-token.js';
import { AuthGuard } from './auth.guard.js';
import { AuthController } from './controllers/auth.controller.js';
import { StaffController } from './controllers/staff.controller.js';
import { AuthService } from './services/auth.service.js';
import { LoginThrottle } from './services/login-throttle.service.js';
import { SessionsService } from './services/sessions.service.js';
import { StaffService } from './services/staff.service.js';

/** Staff sign-in, sessions and accounts; its guard protects every route of the app (D-17). */
@Module({
  controllers: [AuthController, StaffController],
  providers: [
    { provide: AccessTokens, useFactory: () => AccessTokens.fromEnv() },
    SessionsService,
    LoginThrottle,
    AuthService,
    StaffService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
