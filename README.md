# an_ticket_mono — EVENT ticket backend

Шинэ жилийн EVENT-ийн тасалбарын системийн backend. Бүртгэлгүй захиалагч EVENT-ийн тохируулсан дээд тоо хүртэл тасалбар авч QPay-ээр төлнө,
QR тасалбараа и-мэйлээр авна; үүдэнд QR-ийг нэг удаа нэвтрүүлнэ; админ борлуулалт, үлдэгдэл, ирцийн тайлан ба Excel авна.
Frontend тусдаа repo-д байх ба зөвхөн `openapi/openapi.yaml` гэрээгээр холбогдоно.

**Төлөв:** 1-р үе. Суурь бүтэц бэлэн (`GET /v1/health`, `/v1/version`); бизнесийн модуль хараахан байхгүй.

## Локал ажиллуулах

```sh
cp .env.example .env                            # JWT_PRIVATE_KEY, SEED_ADMIN_* бөглөнө
createdb an_ticket && createdb an_ticket_test   # эсвэл: docker compose up -d
pnpm install
pnpm prisma:generate
pnpm prisma:deploy
pnpm build && pnpm seed                         # эхний админ (D-17); дахин ажиллуулахад юу ч өөрчлөхгүй
pnpm start:dev                                  # http://localhost:4000/v1/health
```

API баримт: http://localhost:4000/api/docs (гэрээ JSON-оор `/api/docs-json`). Production-д `API_DOCS=on`-гүй бол
унтраастай; сайт `openapi/` ба `docs/`-ийг уншдаг тул процессыг repo-ийн root-оос ажиллуулна.

## Production-ийн reverse proxy

App нь IP-ээр захиалга ба нэвтрэлтийг л хязгаарлана (D-22, D-42). `GET /v1/public/*` ба төлбөрийн route-ийн ачааллыг
proxy барина. `TRUST_PROXY`-г proxy-ийн тоогоор тохируулна. nginx-ийн жишээ:

```nginx
limit_req_zone $binary_remote_addr zone=public:10m rate=10r/s;

location /v1/public/ {
  limit_req zone=public burst=20 nodelay;
  limit_req_status 429;
  proxy_pass http://app;
}
```

Callback-ийн гарын үсэг хүлээн авсан замаар шалгагдана: proxy замын угтвар хасах, query дахин encode хийхгүй.

## Шалгалт

`pnpm verify` нь Prisma generate, typecheck, oxlint, strict ESLint, OpenAPI lint (Spectral), format, unit ба e2e
тестийг ажиллуулна (e2e нь `TEST_DATABASE_URL`-ийн өгөгдлийн санг арилгана, нэр нь `_test`-ээр төгсөнө).
CI мөн ижил командыг PostgreSQL 17 дээр ажиллуулж, дараа нь `pnpm build` хийнэ.

| Баримт | Юу байна |
|---|---|
| [EVENT-PLAN.md](docs/EVENT-PLAN.md) | Архитектур, 6 үе шат, хүлээн авах шалгуур, нээлтийн нөхцөл |
| [EVENT-BUSINESS-LOGIC.md](docs/EVENT-BUSINESS-LOGIC.md) | Эрх, захиалга, төлбөр, тасалбар, үүд, тайлан, төлөвийн шилжилт, нээлттэй шийдвэр |
| [docs/roadmap.md](docs/roadmap.md), [docs/tasks.json](docs/tasks.json) | Үе шат бүрийн төлөв, одоогийн ажлын алхмууд |
| [.clean/](.clean/README.md) | Эцэслэсэн шийдвэр, модулийн хил |
| [CLAUDE.md](CLAUDE.md) | AI агентын газрын зураг (`AGENTS.md` нь symlink) |

Төлөвлөсөн stack: NestJS, Prisma, PostgreSQL, OpenAPI 3.1, Vitest, Verify.MN QPay ба Email. Зохион байгуулалт `../an_erp_backend`-ийг дагана.
