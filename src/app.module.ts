import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './app.env.js';
import { HealthController } from './health/controllers/health.controller.js';
import { PlatformModule } from './platform/platform.module.js';

@Module({
  imports: [
    // main.ts (and test/env.ts) already loaded .env; this checks the result before any provider is built.
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      validate: validateEnv,
    }),
    PlatformModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
