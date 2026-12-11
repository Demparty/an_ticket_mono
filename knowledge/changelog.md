# Хийгдсэн ажлын log

Өдөр бүр юу хийгдсэнийг бүлэглэсэн тэмдэглэл. Шинэ нь дээрээ. Дэлгэрэнгүй нь `git log`-д,
үлдсэн ажил нь [Roadmap](../docs/roadmap.md)-д. Шинэ migration-ыг deploy мөрөнд нэрээр нь бичнэ.

## 2026-12-11

### Backend-ийн суурь бүтэц (1-р үе, `p1-scaffold`)

- NestJS + Prisma + PostgreSQL, `an_erp_backend`-ийн бүтцээр: `GET /v1/health`, `GET /v1/version`.
- Алдаа бүр RFC 9457, Монгол гарчигтай; хариу бүр `X-Request-Id`, аюулгүй байдлын header-тэй.
- CORS зөвхөн `CORS_ORIGINS`-д заасан frontend origin; production-д заавал, буруу утгатай бол асахгүй.
- `pnpm verify`, CI (PostgreSQL 17), OpenAPI Spectral lint, баримтын холбоос шалгах тест.
- Deploy: migration байхгүй. Шинэ env: `CORS_ORIGINS`.

### Төлөвлөгөө ба төслийн бүтэц

- `EVENT-PLAN.md`, `EVENT-BUSINESS-LOGIC.md`: төлөвийн шилжилт (§7), нээлттэй шийдвэр (§8) нэмэгдэв.
- Frontend, backend тусдаа repo болов; энэ repo зөвхөн backend.
- `CLAUDE.md`, `.clean/`, `docs/roadmap.md`, `docs/tasks.json`, `knowledge/` үүсэв.
