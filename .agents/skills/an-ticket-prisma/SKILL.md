---
name: an-ticket-prisma
description: Prisma 7 + PostgreSQL rules for the AN EVENT ticket backend (this repo). Use before touching prisma/schema.prisma, prisma/migrations, PrismaService, a Prisma query or transaction, or running any prisma command here. Routes to the vendored prisma-cli, prisma-client-api and prisma-orm-setup references and says which of their advice does not apply.
---

# Prisma in the AN EVENT ticket backend

Project rules live in `.clean/` and `CLAUDE.md`; this skill only says how they meet Prisma. Read
`.clean/code-quality.md` (data access, transactions) and `.clean/decisions.md` D-05 before a schema or query change.

## This setup

| Thing | Where / value |
|---|---|
| Version | Prisma **7** (`prisma`, `@prisma/client`, `@prisma/adapter-pg` pinned in `package.json`). Never upgrade to 8 or install `prisma@latest` unasked. |
| Database | PostgreSQL 17 only. Ignore MySQL, SQLite, SQL Server, CockroachDB, MongoDB, Prisma Postgres, `prisma dev`, Compute and Platform advice. |
| Config | `prisma.config.ts` (schema, migrations path, `DATABASE_URL` from `.env`) |
| Schema | `prisma/schema.prisma`, generator `prisma-client` → `src/generated/prisma` (generated, gitignored, never edited) |
| Client | `src/platform/database/prisma.service.ts`: `PrismaPg` adapter, session pinned to UTC; the only place a client is built |
| Local URL | `postgresql://$(whoami)@localhost:5432/an_ticket` (TCP; without the user name Prisma fails with P1010) |
| Test URL | `TEST_DATABASE_URL` must end in `_test`; `test/global-setup.ts` runs `migrate deploy` and fails on schema/migration drift |

## Commands

| Need | Run | Never |
|---|---|---|
| Client after a schema change | `pnpm prisma:generate` | edit `src/generated/` |
| New migration | `cp prisma/schema.prisma $TMPDIR/old.prisma` before editing the schema, then `pnpm -s exec prisma migrate diff --from-schema $TMPDIR/old.prisma --to-schema prisma/schema.prisma --script` into `prisma/migrations/<yyyymmddhhmmss>_<change>/migration.sql`; append the CHECK constraints by hand (Prisma does not write them). `migrate dev` is not used here. | edit a migration already on `main`; `db push` |
| Apply migrations (deploy, e2e) | `pnpm prisma:deploy` | `migrate dev` against a shared or production DB |
| Check drift | `pnpm test:e2e` (global setup) or `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | |
| Wipe a DB | only with the user's explicit consent, per `.agents/skills/prisma-cli/references/agent-safety.md` | `migrate reset`, `--force-reset`, `--accept-data-loss` on your own |

Migrations are forward-only. A schema change ships with its migration in the same change, and its name goes into
the deploy line of `knowledge/changelog.md`.

## Queries and transactions

- Prisma calls stay in the service that owns the data (`src/<module>/`); rows never leave it as domain values.
- Seat count, per-EVENT buyer limit, one-time check-in and payment idempotency are guarded by a constraint or a
  lock inside one transaction, never by a read-then-check in app code (D-05). Use an interactive `$transaction`
  with `SELECT … FOR UPDATE` via `$queryRaw`, or a unique / check constraint the insert hits.
- No Verify.MN or other network call inside a transaction; do it after commit.
- Prove each guard with an e2e test that fires concurrent requests against real PostgreSQL.

## Vendored references (load on demand)

| Topic | File |
|---|---|
| CLI flags: `generate`, `migrate dev/deploy/diff/status/resolve`, `db execute` | `.agents/skills/prisma-cli/references/<command>.md` |
| Destructive command consent | `.agents/skills/prisma-cli/references/agent-safety.md` |
| Interactive transactions, isolation levels, retries | `.agents/skills/prisma-client-api/references/transactions.md` |
| `$queryRaw` / `$executeRaw`, tagged templates (no string-built SQL) | `.agents/skills/prisma-client-api/references/raw-queries.md` |
| CRUD, filters, relations, select/include | `.agents/skills/prisma-client-api/references/{model-queries,filters,relations,query-options}.md` |
| Connection repair (PostgreSQL + adapter-pg) | `.agents/skills/prisma-orm-setup/references/{v7-postgresql,v7-client-setup}.md` |

`prisma-orm-setup` links to skills not installed here (`prisma-8`, `prisma-postgres-setup`, upgrade guides); those
paths are out of scope for this repo.
