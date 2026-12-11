import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { PrismaService } from '../src/platform/database/prisma.service.js';

export type TestApp = NestExpressApplication;

/** The app as main.ts builds it, on the test database; `override` swaps providers such as outside APIs. */
export async function createTestApp(
  override: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<TestApp> {
  const moduleRef = await override(
    Test.createTestingModule({ imports: [AppModule] }),
  ).compile();
  const app = moduleRef.createNestApplication<TestApp>();
  configureApp(app);
  await app.init();
  return app;
}

/**
 * A response body as the shape a test expects. Supertest types it as `any`; naming the shape here is the
 * one place a test trusts the wire shape, and the assertions that follow are what check it.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names the shape
export function bodyOf<T>(res: { body: unknown }): T {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- see above
  return res.body as T;
}

/** Empties every table the migrations created, listed from the catalogue so a new table needs no edit here. */
export async function resetDatabase(prisma: PrismaService) {
  const [{ tables }] = await prisma.$queryRaw<{ tables: string | null }[]>`
    SELECT string_agg(quote_ident(tablename), ', ') AS tables FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  if (tables) await prisma.$executeRawUnsafe(`TRUNCATE ${tables} CASCADE`);
}
