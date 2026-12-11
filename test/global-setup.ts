import { execSync } from 'node:child_process';
import type { TestProject } from 'vitest/node';
import { fieldOf } from '../src/platform/input/body.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** The database the suites use; test/env.ts reads it in each worker. */
    testDatabaseUrl: string;
  }
}

/**
 * Brings the test database to the current migration state before the suite runs, then fails the run
 * when schema.prisma and the migrations no longer describe the same database. `migrate diff --exit-code`
 * answers 2 for a difference; any other failure (no database, bad config) is reported as itself.
 */
export default async function setup(project: TestProject) {
  const { testDatabaseUrl } = await import('./env.js');
  project.provide('testDatabaseUrl', testDatabaseUrl);
  migrate();
}

function migrate() {
  execSync('pnpm exec prisma migrate deploy', {
    stdio: 'inherit',
    env: process.env,
  });
  try {
    execSync(
      'pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code',
      { stdio: 'pipe', env: process.env },
    );
  } catch (error) {
    const output = (stream: 'stdout' | 'stderr') => {
      const value = fieldOf(error, stream);
      return Buffer.isBuffer(value) ? value.toString() : '';
    };
    if (fieldOf(error, 'status') === 2)
      throw new Error(
        `schema.prisma differs from prisma/migrations; add a migration for:\n${output('stdout')}`,
        { cause: error },
      );
    throw new Error(`prisma migrate diff failed:\n${output('stderr')}`, {
      cause: error,
    });
  }
}
