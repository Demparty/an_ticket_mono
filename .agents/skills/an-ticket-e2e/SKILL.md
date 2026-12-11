---
name: an-ticket-e2e
description: Use when writing or changing e2e tests in the AN EVENT ticket backend (this repo), especially tests with concurrency, time, holds and expiry, rate limits, or Verify.MN. Gives the rules that keep them deterministic on real PostgreSQL and in CI.
---

# E2E tests in the AN EVENT ticket backend

Business rules (seats, buyer limit, payment idempotency, one-time QR) are proven end to end on real PostgreSQL
with refusal paths and concurrent requests (CLAUDE.md, work loop step 6). Read `test/app.ts` first: it builds
the app exactly as `main.ts` does and owns the shared helpers.

## Setup

- `TEST_DATABASE_URL` must end in `_test`; `resetDatabase` truncates every table before each test.
- `test/env.ts` sets `TRUST_PROXY=1`: give each simulated buyer its own `X-Forwarded-For` address, or the
  5-orders-per-10-minutes IP limit (D-22) turns later requests into 429.
- Staff calls: `createStaff(prisma, 'admin')` then `signIn(server, 'admin@an.test')`.
- Outside APIs never get called. Swap the provider:
  `createTestApp((b) => b.overrideProvider(VerifyMn).useValue(fake))`. The fake records its calls and can fail
  on demand; unit-test the real client separately with `vi.stubGlobal('fetch', …)`.

## Time

- Never backdate by 1 ms. `expiresAt: Date.now() - 1` and `createdAt: Date.now() - 2` can land on the same
  millisecond and break `order_hold_after_creation`. Backdate by whole seconds (`- 1000`, `- 2000`) or compute
  `now` once.
- To expire a hold, update `expiresAt` and `createdAt` together in the past; the CHECK needs
  `expires_at > created_at`.
- Exact boundaries (the closing second) belong in unit tests of the rule function; e2e proves the refusal.

## Concurrency

- Fire with `Promise.all` and assert the multiset of statuses (`[201×5, 409×7]`) plus the database total
  (`aggregate` of seats), never the order of responses.
- A fake that always succeeds cannot show a race the real service has (Verify.MN answers 409
  `IDEMPOTENCY_IN_PROGRESS` to a parallel request). Model the real answer in the fake or cover it in the client's
  unit test.

## Assertions

- Assert `status` and the Problem `code` (and `errors[].field` / `params`) of each refusal, not only the status.
- Read response bodies through `bodyOf<T>(res)`; no `any`.
- Check what was stored, not only what was answered: a token never appears in its row, an amount comes from the
  order, a failed outside call leaves the order unchanged.
