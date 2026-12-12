import type { NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { appLogger, configureApp, listenPort } from './app.setup.js';
import { apiDocsEnabled, setupApiDocs } from './docs/api-docs.js';
import { onlineSalesEnabled } from './platform/online-sales.js';

try {
  process.loadEnvFile('.env');
} catch {
  // .env is optional in production; variables come from the environment
}

// Imported after the env is loaded: PrismaService reads DATABASE_URL when constructed.
const { AppModule } = await import('./app.module.js');
const { HoldExpiry } =
  await import('./payments/services/hold-expiry.service.js');

const port = listenPort();
// Partial<>: the options type names a Nest class, which a plain literal would claim to be.
const options: Partial<NestApplicationOptions> = { logger: appLogger() };
const app = await NestFactory.create<NestExpressApplication>(
  AppModule,
  options,
);
configureApp(app);
if (apiDocsEnabled()) setupApiDocs(app);
app.enableShutdownHooks();
await app.listen(port);
if (onlineSalesEnabled()) app.get(HoldExpiry).start();
