import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // .claude/ holds agent worktrees, full copies of the repo with their own tests.
    exclude: [...configDefaults.exclude, '.claude/**'],
    setupFiles: ['./test/env.ts'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
