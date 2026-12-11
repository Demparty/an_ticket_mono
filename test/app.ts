import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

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
