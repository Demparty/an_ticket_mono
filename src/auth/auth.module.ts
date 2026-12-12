import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccessTokens } from './access-token.js';
import { AuthGuard } from './auth.guard.js';
import { BuyerAuthController } from './buyer/buyer-auth.controller.js';
import { BuyerAuthService } from './buyer/buyer-auth.service.js';
import { BuyerSessionsService } from './buyer/buyer-sessions.service.js';
import { GoogleIdTokenVerifier } from './buyer/google-id-token.js';
import { AuthController } from './controllers/auth.controller.js';
import { StaffController } from './controllers/staff.controller.js';
import { AuthService } from './services/auth.service.js';
import { LoginThrottle } from './services/login-throttle.service.js';
import { SessionsService } from './services/sessions.service.js';
import { StaffService } from './services/staff.service.js';

/** Staff sign-in and buyer Google auth; guard protects every route (D-17, D-45). */
@Module({
  controllers: [AuthController, StaffController, BuyerAuthController],
  providers: [
    { provide: AccessTokens, useFactory: () => AccessTokens.fromEnv() },
    {
      provide: GoogleIdTokenVerifier,
      useFactory: () => GoogleIdTokenVerifier.fromEnv(),
    },
    SessionsService,
    BuyerSessionsService,
    LoginThrottle,
    AuthService,
    BuyerAuthService,
    StaffService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
