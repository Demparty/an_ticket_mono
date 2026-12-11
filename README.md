# an_ticket_mono — EVENT ticket backend

Шинэ жилийн EVENT-ийн тасалбарын системийн backend. Бүртгэлгүй захиалагч 1–20 тасалбар авч QPay-ээр төлнө,
QR тасалбараа и-мэйлээр авна; үүдэнд QR-ийг нэг удаа нэвтрүүлнэ; админ борлуулалт, үлдэгдэл, ирцийн тайлан ба Excel авна.
Frontend тусдаа repo-д байх ба зөвхөн `openapi/openapi.yaml` гэрээгээр холбогдоно.

**Төлөв:** төлөвлөлтийн шат, код хараахан байхгүй.

| Баримт | Юу байна |
|---|---|
| [EVENT-PLAN.md](EVENT-PLAN.md) | Архитектур, 6 үе шат, хүлээн авах шалгуур, нээлтийн нөхцөл |
| [EVENT-BUSINESS-LOGIC.md](EVENT-BUSINESS-LOGIC.md) | Эрх, захиалга, төлбөр, тасалбар, үүд, тайлан, төлөвийн шилжилт, нээлттэй шийдвэр |
| [docs/roadmap.md](docs/roadmap.md), [docs/tasks.json](docs/tasks.json) | Үе шат бүрийн төлөв, одоогийн ажлын алхмууд |
| [.clean/](.clean/README.md) | Эцэслэсэн шийдвэр, модулийн хил |
| [CLAUDE.md](CLAUDE.md) | AI агентын газрын зураг (`AGENTS.md` нь symlink) |

Төлөвлөсөн stack: NestJS, Prisma, PostgreSQL, OpenAPI 3.1, Vitest, Verify.MN QPay ба Email. Зохион байгуулалт `../an_erp_backend`-ийг дагана.
