import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { GoogleIdTokenVerifier } from '../src/auth/buyer/google-id-token.js';
import { hashPassword } from '../src/auth/password.js';
import { fieldOf } from '../src/platform/input/body.js';
import { Problem } from '../src/platform/problems/problem.js';
import type { Role } from '../src/platform/http/principal.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { PrismaService } from '../src/platform/database/prisma.service.js';

export type TestApp = NestExpressApplication;

/** The app as main.ts builds it, on the test database; `override` swaps providers such as outside APIs. */
export async function createTestApp(
  override: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<TestApp> {
  const moduleRef = await override(
    Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleIdTokenVerifier)
      .useValue({ verify: verifyFakeGoogleToken } satisfies Pick<
        GoogleIdTokenVerifier,
        'verify'
      >),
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

export const TEST_PASSWORD = 'correct horse battery';

/** A staff row straight in the database, password TEST_PASSWORD. */
export async function createStaff(
  prisma: PrismaService,
  role: Role,
  email = `${role}@an.test`,
) {
  return prisma.staff.create({
    data: {
      email,
      name: role === 'admin' ? 'Админ' : 'Шалгагч',
      role,
      passwordHash: await hashPassword(TEST_PASSWORD),
    },
  });
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

/** Signs in through the API and returns the token pair. */
export async function signIn(
  server: Server,
  email: string,
  password = TEST_PASSWORD,
): Promise<Tokens> {
  const res = await request(server)
    .post('/v1/auth/login')
    .send({ email, password });
  if (res.status !== 200)
    throw new Error(`sign-in failed: ${String(res.status)}`);
  return bodyOf<{ data: Tokens }>(res).data;
}

export interface BuyerTokens extends Tokens {
  refreshTokenExpiresAt: string;
  buyer: { id: string; email: string; name: string | null };
}

/** Signs a buyer in through the test app's Google provider. */
export async function signInBuyer(
  server: Server,
  profile: { sub: string; email: string; name?: string } = {
    sub: 'buyer-sub-1',
    email: 'buyer@example.mn',
    name: 'Buyer',
  },
): Promise<BuyerTokens> {
  const res = await request(server)
    .post('/v1/auth/buyer/google')
    .send({ idToken: `test:${JSON.stringify(profile)}` });
  if (res.status !== 200)
    throw new Error(`buyer sign-in failed: ${String(res.status)}`);
  return bodyOf<{ data: BuyerTokens }>(res).data;
}

function verifyFakeGoogleToken(idToken: string) {
  if (!idToken.startsWith('test:'))
    return Promise.reject(new Problem(401, 'invalid_google_token'));
  const profile: unknown = JSON.parse(idToken.slice('test:'.length));
  const sub = fieldOf(profile, 'sub');
  const email = fieldOf(profile, 'email');
  const name = fieldOf(profile, 'name');
  if (typeof sub !== 'string' || typeof email !== 'string')
    return Promise.reject(new Problem(401, 'invalid_google_token'));
  return Promise.resolve({
    sub,
    email: email.toLowerCase(),
    emailVerified: true,
    name: typeof name === 'string' ? name : null,
    picture: null,
  });
}
