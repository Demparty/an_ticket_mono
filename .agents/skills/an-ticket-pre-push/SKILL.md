---
name: an-ticket-pre-push
description: Use before committing, pushing, opening a PR or saying "done" in the AN EVENT ticket backend (this repo). Gives the exact local verify command, which extra step each kind of change needs (migration, OpenAPI, docs), how to push and read CI from the Claude Code sandbox, and what to report.
---

# Before a push in the AN EVENT ticket backend

`pnpm verify` is the gate: prisma generate, tsc, oxlint, strict eslint, Spectral, prettier check, vitest unit,
then e2e on real PostgreSQL. CI runs the same plus `pnpm build`. Run it once, after the last edit; never repeat
a passing run only because a commit or push follows.

## Run

```sh
pnpm -s format
TEST_DATABASE_URL="postgresql://$(whoami)@localhost:5432/an_ticket_test" \
DATABASE_URL="postgresql://$(whoami)@localhost:5432/an_ticket" pnpm -s verify
```

## Claude Code sandbox

- Postgres over TCP only, user name in the URL (without it: P1010). `pnpm install` / `pnpm add` need
  `--config.virtual-store-dir="$TMPDIR/an-ticket-vstore"` and the `registry.npmjs.org` host.
- Bash cannot write `.claude/settings*.json`, `.claude/skills`, `.agents/skills`, `.git/config`. Skill files:
  use the Edit/Write tool. Settings: write the file to the scratchpad and give the user the command.
- GateGuard asks for facts on the first write of a new file outside `test/**`, `docs/**`, `knowledge/**`,
  `.clean/**`, `src/**/*.spec.ts`, and on a Bash command whose text looks destructive (a heredoc with `DELETE`):
  state the facts in one line and retry, or write the file with the Write tool.
- `open`, `osascript` and processes started by earlier commands are out of reach; say so and give the command.

## Extra step by change

| The diff touches | Also |
|---|---|
| `prisma/schema.prisma` | a new forward-only migration (`an-ticket-prisma` skill); its name in the deploy line of `knowledge/changelog.md` |
| an already applied migration (only on an unmerged branch) | reset the test DB first: `psql "postgresql://$(whoami)@localhost:5432/an_ticket_test" -qc 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'` |
| `openapi/openapi.yaml` | contract before code; a new tag also goes into the `x-tagGroups` list in `test/docs.e2e-spec.ts` |
| `docs/EVENT-*.md` | edit rows in place: `knowledge/wiki/` cites them by `#L<line>`; grep `#L` there if lines move |
| an env variable | its rule in `src/app.env.ts` (via the reading code's `fromEnv`), a commented line in `.env.example`, a test value in `test/env.ts` if e2e needs one |
| tests that are concurrent, time-based or call an outside API | `an-ticket-e2e` skill |
| payments, auth, tokens, personal data | `ecc:security-reviewer` before the commit |
| a migration or a locking query | `ecc:database-reviewer` before the commit |

Also update `docs/tasks.json` (`passes: true` only when `done_when` is proven), `knowledge/changelog.md`, and
`.clean/decisions.md` / `.clean/architecture.md` when the change sets a lasting rule or moves a module boundary.

## Commit and push

- Branch off `main` (`feat/…`, `fix/…`, `docs/…`); never push to `main`.
- Commit as `git -c user.name=Demparty -c user.email=dev@an.mn commit -m "feat: …"`. No AI name, no `Co-Authored-By`.
- Push with `git push origin <branch>`. A 403 naming another account means `gh`'s active account changed; ask
  the user to run `gh auth switch -h github.com -u Demparty`. Never switch it yourself.
- CI logs: `gh run view --log` cannot write `~/.cache/gh` here. Use
  `gh api repos/Demparty/an_ticket_mono/actions/jobs/<job-id>/logs` (job ids from
  `gh api repos/Demparty/an_ticket_mono/actions/runs/<run-id>/jobs --jq '.jobs[].id'`), allowing the blob host
  the sandbox names.

## Report

Name the commands that ran and their result (test counts), what was not run, and the reviews done. Never call
work done on a red or skipped check.
