import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // .claude/ holds agent worktrees, full copies of the repo with their own tests.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
});
