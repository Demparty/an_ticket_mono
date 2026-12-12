import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

/**
 * The import direction of .clean/architecture.md (L1): each module may name only these others. src/generated/
 * (Prisma) is open to all. A new module or edge changes this table and architecture.md together.
 */
const MODULE_DEPENDENCIES = {
  platform: [],
  auth: ['platform'],
  events: ['platform', 'auth'],
  tickets: ['platform', 'events'],
  orders: ['platform', 'events', 'tickets'],
  payments: ['platform', 'orders'],
  reports: ['platform', 'events', 'tickets'],
  docs: ['platform'],
  health: ['platform'],
};
const MODULES = Object.keys(MODULE_DEPENDENCIES);

const importDirection = Object.entries(MODULE_DEPENDENCIES).map(
  ([module, allowed]) => {
    const forbidden = MODULES.filter(
      (other) => other !== module && !allowed.includes(other),
    );
    return {
      files: [`src/${module}/**/*.ts`],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                regex: `^(\\./)?(\\.\\./)+(${forbidden.join('|')})(/|$)`,
                message: `${module} may import only ${allowed.join(', ') || 'no other module'} (.clean/architecture.md).`,
              },
            ],
          },
        ],
      },
    };
  },
);

export default defineConfig(
  // .claude/ holds agent worktrees: whole copies of the repo that are not this checkout's code.
  globalIgnores(['**/dist/', '**/coverage/', 'src/generated/', '.claude/']),
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
    rules: {
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },
  {
    // Nest modules can be empty: @Module supplies their wiring metadata (the docs e2e builds an empty one).
    files: ['src/**/*.module.ts', 'test/docs.e2e-spec.ts'],
    rules: {
      '@typescript-eslint/no-extraneous-class': [
        'error',
        { allowWithDecorator: true },
      ],
    },
  },
  ...importDirection,
);
