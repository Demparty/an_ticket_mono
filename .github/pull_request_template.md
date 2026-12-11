## What and why

<!-- What changes for API clients (the frontend) or buyers, and the reason. -->

## Checks

- [ ] `pnpm verify` green locally (CI also runs `pnpm build`)
- [ ] New or changed routes: `openapi/openapi.yaml` first, `x-permission` set; breaking changes announced to the frontend
- [ ] Seat, buyer limit, payment idempotency or one-time QR touched: e2e on real PostgreSQL with concurrent requests
- [ ] New problem codes have Mongolian text in `src/platform/problems/messages.mn.json`
- [ ] No real buyer data, ticket links or merchant keys in code, tests or logs
- [ ] `knowledge/changelog.md` updated (new migrations named for deploy); `docs/roadmap.md` / `docs/tasks.json` status updated
