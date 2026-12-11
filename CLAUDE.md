# AN EVENT ticket backend

Шинэ жилийн EVENT-ийн тасалбарын системийн **backend**: захиалга, QPay төлбөр, QR тасалбар, үүдний шалгалт, тайлан.
NestJS, Prisma, PostgreSQL, гараар бичсэн OpenAPI 3.1. Frontend тусдаа repo; энд frontend код бичихгүй.
1-р үеийн суурь бүтэц (`/v1/health`, алдааны хэлбэр, CORS, тест, CI) бий; бизнесийн модуль хараахан байхгүй. Энэ файл бол газрын зураг: дүрмийг өөрөө агуулахгүй, хаана байгааг заана.

## Хаана юу байна

| Хэрэгтэй үед | Унших |
|---|---|
| Юу бүтээх, ямар дарааллаар | [EVENT-PLAN.md](docs/EVENT-PLAN.md) |
| Бизнесийн дүрэм, тооцоо, төлөвийн шилжилт, нээлттэй асуулт | [EVENT-BUSINESS-LOGIC.md](docs/EVENT-BUSINESS-LOGIC.md) |
| Код бичих, review хийх дүрэм | [.clean/code-quality.md](.clean/code-quality.md) |
| Гаргасан шийдвэр ба шалтгаан (маргахгүй) | [.clean/decisions.md](.clean/decisions.md) |
| Нээлттэй cleanup ажил | [.clean/ledger.md](.clean/ledger.md) |
| Модулийн хил, импортын чиглэл, frontend-тэй гэрээ | [.clean/architecture.md](.clean/architecture.md) |
| Үе шат бүрийн төлөв | [docs/roadmap.md](docs/roadmap.md) |
| Одоо хийж буй ажлын алхмууд | [docs/tasks.json](docs/tasks.json) |
| Өдөр бүр юу хийгдсэн | [knowledge/changelog.md](knowledge/changelog.md) |
| Захиалагчийн шийдвэр, Verify.MN-ийн баримт | [knowledge/wiki/index.md](knowledge/wiki/index.md) (`/wiki` skill) |
| API гэрээ (frontend-тэй цорын ганц холбоос) | [openapi/openapi.yaml](openapi/openapi.yaml); route-оос өмнө бичнэ |
| Локал орчин, env, шалгах команд | [README.md](README.md), `.env.example`, [.clean/context.json](.clean/context.json) |
| Зохион байгуулалтын жишээ | `../an_erp_backend` (CLAUDE.md, .clean/, docs/, test/). Домэйн дүрмийг нь хуулахгүй. |

## Ажлын мөчлөг

1. **Чиглэл ав**: `git status`, `git log --oneline -10`, changelog-ийн сүүлийн өдөр, `docs/tasks.json`-ийн `passes: false` эхний ажил.
2. **Шийдвэр шалга**: ажил [EVENT-BUSINESS-LOGIC.md §8](docs/EVENT-BUSINESS-LOGIC.md#8-нээлттэй-шийдвэр)-ийн
   эцэслээгүй асуултаас хамаарвал эхлүүлэхгүй, хэрэглэгчээс асуу. Хариултыг §8 ба `decisions.md`-д бич.
   Домэйн, API, library-ийн асуултыг `mattpocock-skills:research`-аар судалж, төлөвлөгөөг кодоос өмнө
   `mattpocock-skills:grilling`-ээр шалга.
3. **Нэг ажил**: кодоос өмнө `tasks.json`-д `id`, `title`, `done_when`, `passes: false`-ээр бүртгэ.
4. **Гэрээ эхэлж**: route, field өөрчлөгдөх бол OpenAPI-г эхэлж, дараа нь код. Гэрээг эвдэх өөрчлөлтийг frontend-д мэдэгдэнэ.
5. **Жинхэнэ замаар батал**: суудал, лимит, төлбөрийн idempotency, QR нэг удаа гэх дүрмийг бодит
   PostgreSQL дээрх e2e-ээр, зэрэгцээ хүсэлт оруулж шалгана. Verify.MN-ийг тестэд дуурайна.
6. **Review**: commit-оос өмнө `ponytail:ponytail-review`, `mattpocock-skills:code-review`;
   төлбөр, эрх, холбоос үүсгэх кодонд `ecc:security-reviewer`.
7. **Төлөвөө шинэчил**: `done_when` биелсэн бол `passes: true`; changelog-д өдрийн мөр (migration байвал
   deploy мөрөнд нэрээр нь), roadmap-ийн төлөв, урт хугацааны шийдвэрийг `decisions.md`-д.
8. **Дуусгах**: `pnpm verify` ногоон (CI мөн `pnpm build`).
   Ажиллуулсан, ажиллуулаагүй шалгалтаа тайлагна. Commit хэрэглэгч хүсэхэд л.

| Ажил | Skill |
|---|---|
| NestJS module, guard, DTO | `ecc:nestjs-patterns`, `ecc:backend-patterns` |
| Schema, migration | `ecc:prisma-patterns`, `ecc:database-migrations`, `ecc:postgres-patterns` |
| OpenAPI | `ecc:api-design` |
| Тест | `ecc:tdd-workflow`, `ecc:e2e-testing` |
| Review agent | `ecc:typescript-reviewer`, `ecc:database-reviewer`, `ecc:security-reviewer` |

## Branch, commit

- `main` руу шууд push хийхгүй. Branch: `feat/…`, `fix/…`, `docs/…`.
- Commit англиар: `feat: …`, `fix: …`, `docs: …`. AI-ийн нэр, `Co-Authored-By` бичихгүй.

## Мэдэгдэхгүй бол цаг алддаг зүйлс

- **E2E өгөгдлийн сангаа арилгадаг**: `TEST_DATABASE_URL`-ийн нэр `_test`-ээр төгсөх ёстой.
- **Schema өөрчилсөн бол migration**: e2e эхлэхдээ `schema.prisma` ба `prisma/migrations` зөрвөл унана.
- **`src/generated/`** нь `pnpm prisma:generate`-ийн гаралт; гараар засахгүй, git-д орохгүй.
- **Claude Code sandbox дотор**: локал Postgres хаалттай тул e2e-г CI шалгана. `pnpm install` repo доторх
  `.vscode` хавтсанд бичиж чадахгүй тул `--config.virtual-store-dir="$TMPDIR/an-ticket-vstore"` нэмнэ.

## Мэдлэг хаана хадгалагдах вэ

Дээрээс доош: дээд давхарга хүчтэй, доод давхарга түр.

1. **Механик шалгалт** (spectral, eslint, тест, `src/docs-links.spec.ts`): хэзээ ч зөрчиж болохгүй дүрэм.
2. **`CLAUDE.md`, `.clean/`, `docs/`** (git-д, EVENT-*.md орно): кодын болон бизнесийн баталгаажсан дүрэм ба шийдвэр.
   **`knowledge/`** (git-д): гадны эх сурвалж ба ажлын түүх; дүрмийг [conventions](knowledge/wiki/conventions.md)-оос үз.
3. **`.claude/napkin.md`** (gitignore-д, хувийн ноорог): шинэ сургамж эхлээд энд орно.

Napkin-ий нэг сургамж хоёр дахь удаагаа хэрэг болвол дээш нь шилжүүл: механикаар барих боломжтой бол
шалгалт нэм, үгүй бол энд нэг мөр нэм, дараа нь napkin-ээс устга. Энэ файл 100 мөрөөс хэтрэхгүй.

## Хэзээ ч бүү

- Frontend код (React, хуудас, камер) энэ repo-д нэм. Frontend-д хэрэгтэй зүйл API хариунд л орно.
- Эрх, үнэ, лимит, төлбөрийн төлөв, ирцийг frontend шийднэ гэж найд. Backend л шийднэ.
- Verify.MN буцах URL-ийг төлбөрийн баталгаа гэж үз.
- Бодит захиалагчийн мэдээлэл, тасалбарын холбоос, merchant түлхүүрийг repo, тест, log-д оруул.
- `TODO`, хоосон handler, хуурамч хариуг «дууссан» гэж тайлагна.
