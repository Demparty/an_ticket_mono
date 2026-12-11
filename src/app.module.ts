import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './app.env.js';
import { AuthModule } from './auth/auth.module.js';
import { EventsModule } from './events/events.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { HealthController } from './health/controllers/health.controller.js';
import { PlatformModule } from './platform/platform.module.js';
import { ReportsModule } from './reports/reports.module.js';

@Module({
  imports: [
    // main.ts (and test/env.ts) already loaded .env; this checks the result before any provider is built.
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      validate: validateEnv,
    }),
    PlatformModule,
    AuthModule,
    EventsModule,
    OrdersModule,
    PaymentsModule,
    ReportsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
