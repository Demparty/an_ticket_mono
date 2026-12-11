import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = resolve('.');
const LINK = /\]\(([^)\s#]+)(?:#[^)\s]*)?\)/g;
/** `src/…`, `test/…`, `prisma/…`, `openapi/…` in backticks, with an optional `:line` suffix. */
const CODE_PATH = /`((?:src|test|prisma|openapi)\/[^`\s]+)`/g;

/** The hand-written documents people and agents navigate by. */
function documents(): string[] {
  const markdownIn = (dir: string, recursive = false) =>
    readdirSync(dir, { recursive })
      .map(String)
      .filter((name) => name.endsWith('.md'))
      .map((name) => join(dir, name));
  return [
    'README.md',
    'CLAUDE.md',
    ...markdownIn('docs'),
    ...markdownIn('.clean'),
    'knowledge/changelog.md',
    // Wiki citations are plain markdown links; [[wikilinks]] are /wiki lint's job.
    ...markdownIn('knowledge/wiki', true),
  ];
}

describe('documentation links', () => {
  it('point at files that exist in the repository', () => {
    const broken: string[] = [];
    for (const file of documents()) {
      for (const [, target] of readFileSync(file, 'utf8').matchAll(LINK)) {
        if (/^[a-z]+:/i.test(target)) continue;
        const path = resolve(dirname(file), decodeURIComponent(target));
        // Sibling repositories (an_erp_backend, the frontend) are not checked out here.
        if (relative(ROOT, path).startsWith('..')) continue;
        if (!existsSync(path)) broken.push(`${file} → ${target}`);
      }
    }
    // Fix the link or the moved file; a stale link sends the next reader nowhere.
    expect(broken).toEqual([]);
  });

  it('name code paths that exist in the repository', () => {
    const stale: string[] = [];
    for (const file of documents()) {
      for (const [, path] of readFileSync(file, 'utf8').matchAll(CODE_PATH)) {
        // Templates (`src/<module>/`) and globs (`test/*.e2e-spec.ts`) name no single file.
        if (/[<>*{}…]/.test(path)) continue;
        const withoutLines = path.replace(/:[\d,-]+$/, '');
        if (!existsSync(withoutLines)) stale.push(`${file} → ${path}`);
      }
    }
    // Refactors move files; update the path the text names.
    expect(stale).toEqual([]);
  });
});
