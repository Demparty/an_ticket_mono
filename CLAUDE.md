# AN EVENT ticket backend

Шинэ жилийн EVENT-ийн тасалбарын системийн **backend**: захиалга, QPay төлбөр, QR тасалбар, үүдний шалгалт, тайлан.
NestJS, Prisma, PostgreSQL, гараар бичсэн OpenAPI 3.1. Frontend тусдаа repo; энд frontend код бичихгүй.
Үе шатын төлөв [roadmap](docs/roadmap.md)-д. Энэ файл бол газрын зураг: дүрмийг өөрөө агуулахгүй, хаана байгааг заана.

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

1. **Чиглэл ав**: `git status`, `git log --oneline -10`, changelog-ийн сүүлийн өдөр, `docs/tasks.json`.
2. **Суурь шалга**: эхлэхээс өмнө `pnpm verify` ногоон эсэхийг мэд. Улаан бол эхлээд засах эсвэл
   хэрэглэгчид мэдэгдэнэ; шинэ ажлыг эвдэрсэн суурин дээр овоолохгүй.
3. **Нэг ажил**: `tasks.json`-ийн `passes: false` эхний ажил, эсвэл хэрэглэгчийн өгсөн нэг ажил.
   Ажил бүрийг кодоос өмнө `tasks.json`-д `id`, `title`, `done_when`, `passes: false`-ээр бүртгэ.
   Замдаа олдсон бусад асуудлыг roadmap (бүтээгдэхүүн) эсвэл `.clean/ledger.md` (cleanup)-д бичээд үргэлжлүүл.
4. **Шийдвэр шалга**: ажил [EVENT-BUSINESS-LOGIC.md §8](docs/EVENT-BUSINESS-LOGIC.md#8-нээлттэй-шийдвэр)-ийн
   эцэслээгүй асуултаас хамаарвал эхлүүлэхгүй, хэрэглэгчээс асуу. Хариултыг §8 ба `decisions.md`-д бич.
   **Судалгаа mattpocock-оор**: домэйн, API, library-ийн асуултыг `mattpocock-skills:research`-аар судалж,
   төлөвлөгөөг кодоос өмнө `mattpocock-skills:grilling`-ээр шалга. Том backend feature (захиалга, төлбөр, check-in) бол `/ecc:multi-backend`.
5. **Гэрээ эхэлж**: route, field өөрчлөгдөх бол OpenAPI-г эхэлж, дараа нь код. Гэрээг эвдэх өөрчлөлтийг
   frontend-д мэдэгдэнэ. **Хөгжүүлэлт ECC-ээр**: бичихээс өмнө доорх хүснэгтийн `ecc:*` skill-ийг ачаал.
6. **Жинхэнэ замаар батал**: суудал, лимит, төлбөрийн idempotency, QR нэг удаа гэх дүрмийг бодит
   PostgreSQL дээрх e2e-ээр, татгалзах замууд ба зэрэгцээ хүсэлт оруулж шалгана. Verify.MN-ийг тестэд дуурайна.
7. **Review ponytail + mattpocock-оор**: commit-оос өмнө `ponytail:ponytail-review` (илүүдэл код) ба `mattpocock-skills:code-review`
   (`main`-аас хойш; standards ба spec) ажиллуулж, олдсоныг зас. Эрсдэлтэй хэсэгт доорх review agent нэм.
8. **Төлөвөө шинэчил**: `done_when` биелсэн бол `passes: true`; changelog-д өдрийн мөр (migration байвал
   deploy мөрөнд нэрээр нь), roadmap-ийн төлөв, урт хугацааны шийдвэрийг `decisions.md`-д.
9. **Дуусгах**: [an-ticket-pre-push](.agents/skills/an-ticket-pre-push/SKILL.md)-ийн дагуу `pnpm verify` ногоон (CI мөн `pnpm build`).
   Ажиллуулсан, ажиллуулаагүй шалгалтаа (review-ийг оруулаад) тайлагна. PR-ийг [an-ticket-pr](.agents/skills/an-ticket-pr/SKILL.md)-ээр;
   merge зөвхөн тухайн PR-ийг хэрэглэгч зөвшөөрсний дараа.

Skill-ийн чиглэл ([D-15](.clean/decisions.md)): хөгжүүлэлт `ecc:*`, review `ponytail` + `mattpocock-skills`,
судалгаа `mattpocock-skills`, Swagger docs UI `ui-ux-pro-max`.

| Ажил | Skill (Claude Code plugin) |
|---|---|
| Module, controller, guard, DTO | `ecc:nestjs-patterns`, `ecc:backend-patterns` |
| Schema, migration, query | `ecc:prisma-patterns`, `ecc:database-migrations`, `ecc:postgres-patterns` |
| Prisma 7 команд, migration, query, transaction | `.agents/skills/an-ticket-prisma/SKILL.md` (энэ repo-ийн дүрэм, vendor `prisma-*` skill руу заана) |
| Commit, push, CI, PR, merge | `.agents/skills/an-ticket-pre-push/`, `.agents/skills/an-ticket-pr/` |
| E2E: зэрэг хүсэлт, цаг, нөөцийн хугацаа, Verify.MN-ийн fake | `.agents/skills/an-ticket-e2e/SKILL.md` |
| Суудал, лимитийн түгжээ, зэрэгцээ захиалга | `ecc:postgres-patterns`, `ecc:prisma-patterns` (transaction) |
| Route, OpenAPI гэрээ | `ecc:api-design` |
| Verify.MN төлбөр, callback, idempotency | `ecc:backend-patterns`, `ecc:security-review` |
| Нэвтрэлт, эрх, тасалбар/QR token, хувийн мэдээлэл | `ecc:security-review` |
| Тест | `ecc:tdd-workflow`, `ecc:e2e-testing` |
| Swagger docs UI (хуудасны харагдац, уншигдах байдал) | `ui-ux-pro-max:ui-ux-pro-max`, дараа нь `pnpm build` ба browser |
| Захиалагчийн шийдвэр, Verify.MN баримт хадгалах | `/wiki` |
| Review agent | `ecc:typescript-reviewer`, `ecc:database-reviewer` (migration, query), `ecc:security-reviewer` (төлбөр, эрх, token) |

## Branch, commit

- `main` руу шууд push хийхгүй. Branch: `feat/…`, `fix/…`, `docs/…`.
- Commit англиар: `feat: …`, `fix: …`, `docs: …`. AI-ийн нэр, `Co-Authored-By` бичихгүй.

## Мэдэгдэхгүй бол цаг алддаг зүйлс

- **E2E өгөгдлийн сангаа арилгадаг**: `TEST_DATABASE_URL`-ийн нэр `_test`-ээр төгсөх ёстой.
- **Schema өөрчилсөн бол migration**: e2e эхлэхдээ `schema.prisma` ба `prisma/migrations` зөрвөл унана.
- **`src/generated/`** нь `pnpm prisma:generate`-ийн гаралт; гараар засахгүй, git-д орохгүй.
- **Claude Code sandbox дотор**: Postgres-т TCP-ээр л, push, CI log, `pnpm install` — [an-ticket-pre-push](.agents/skills/an-ticket-pre-push/SKILL.md).
- **Skill-ийн ганц гэр** `.agents/skills/` ([architecture](.clean/architecture.md#repo)); `.claude/skills`, `.windsurf/skills` нь түүн рүү заасан symlink. Шинэ tool нэмэхэд мөн symlink.

## Мэдлэг хаана хадгалагдах вэ

Дээрээс доош: дээд давхарга хүчтэй, доод давхарга түр.

1. **Механик шалгалт** (spectral, eslint, тест, `src/docs-links.spec.ts`): хэзээ ч зөрчиж болохгүй дүрэм.
2. **`CLAUDE.md`, `.clean/`, `docs/`, `.agents/skills/an-ticket-*`** (git-д): баталгаажсан дүрэм, шийдвэр, давтагддаг арга.
   **`knowledge/`** (git-д): гадны эх сурвалж ба ажлын түүх; дүрмийг [conventions](knowledge/wiki/conventions.md)-оос үз.
3. **`.claude/napkin.md`** (gitignore-д, хувийн ноорог): шинэ сургамж эхлээд энд орно.

Napkin-ий нэг сургамж хоёр дахь удаагаа хэрэг болвол дээш нь шилжүүл: механикаар барих боломжтой бол
шалгалт нэм, нэг ажлын алхам бол тохирох `an-ticket-*` skill-д, үгүй бол энд нэг мөр; дараа нь napkin-ээс устга.
`AGENTS.md` нь энэ файлын symlink (Codex уншина): энийг засна. Энэ файл 100 мөрөөс хэтрэхгүй.

## Хэзээ ч бүү

- Frontend код (React, хуудас, камер) энэ repo-д нэм; ганц үл хамаарах нь `openapi.yaml`-аас үүсэх Swagger docs UI (D-14). Frontend-д хэрэгтэй зүйл API хариунд л орно.
- Эрх, үнэ, лимит, төлбөрийн төлөв, ирцийг frontend шийднэ гэж найд. Backend л шийднэ.
- Verify.MN буцах URL-ийг төлбөрийн баталгаа гэж үз.
- Бодит захиалагчийн мэдээлэл, тасалбарын холбоос, merchant түлхүүрийг repo, тест, log-д оруул.
- `TODO`, хоосон handler, хуурамч хариуг «дууссан» гэж тайлагна.
