# AN EVENT ticket backend

Шинэ жилийн EVENT-ийн тасалбарын системийн **backend**: захиалга, QPay төлбөр, QR тасалбар, үүдний шалгалт, тайлан.
NestJS, Prisma, PostgreSQL, гараар бичсэн OpenAPI 3.1. Frontend тусдаа repo; энд frontend код бичихгүй.
Одоогоор код байхгүй; баримт ба шийдвэр л бий. Энэ файл бол газрын зураг: дүрмийг өөрөө агуулахгүй, хаана байгааг заана.

## Хаана юу байна

| Хэрэгтэй үед | Унших |
|---|---|
| Юу бүтээх, ямар дарааллаар | [EVENT-PLAN.md](EVENT-PLAN.md) |
| Бизнесийн дүрэм, тооцоо, төлөвийн шилжилт, нээлттэй асуулт | [EVENT-BUSINESS-LOGIC.md](EVENT-BUSINESS-LOGIC.md) |
| Гаргасан шийдвэр ба шалтгаан (маргахгүй) | [.clean/decisions.md](.clean/decisions.md) |
| Модулийн хил, импортын чиглэл, frontend-тэй гэрээ | [.clean/architecture.md](.clean/architecture.md) |
| Үе шат бүрийн төлөв | [docs/roadmap.md](docs/roadmap.md) |
| Одоо хийж буй ажлын алхмууд | [docs/tasks.json](docs/tasks.json) |
| API гэрээ (frontend-тэй цорын ганц холбоос) | `openapi/openapi.yaml` (1-р үед үүснэ; route-оос өмнө бичнэ) |
| Зохион байгуулалтын жишээ | `../an_erp_backend` (CLAUDE.md, .clean/, docs/, test/). Домэйн дүрмийг нь хуулахгүй. |

## Ажлын мөчлөг

1. **Чиглэл ав**: `git status`, `git log --oneline -10`, `docs/tasks.json`-ийн `passes: false` эхний ажил.
2. **Шийдвэр шалга**: ажил [EVENT-BUSINESS-LOGIC.md §8](EVENT-BUSINESS-LOGIC.md#8-нээлттэй-шийдвэр)-ийн
   эцэслээгүй асуултаас хамаарвал эхлүүлэхгүй, хэрэглэгчээс асуу. Хариултыг §8 ба `decisions.md`-д бич.
3. **Нэг ажил**: кодоос өмнө `tasks.json`-д `id`, `title`, `done_when`, `passes: false`-ээр бүртгэ.
4. **Гэрээ эхэлж**: route, field өөрчлөгдөх бол OpenAPI-г эхэлж, дараа нь код. Гэрээг эвдэх өөрчлөлтийг frontend-д мэдэгдэнэ.
5. **Жинхэнэ замаар батал**: суудал, лимит, төлбөрийн idempotency, QR нэг удаа гэх дүрмийг бодит
   PostgreSQL дээрх e2e-ээр, зэрэгцээ хүсэлт оруулж шалгана. Verify.MN-ийг тестэд дуурайна.
6. **Review**: commit-оос өмнө `ponytail:ponytail-review`, `mattpocock-skills:code-review`;
   төлбөр, эрх, холбоос үүсгэх кодонд `ecc:security-reviewer`.
7. **Дуусгах**: `pnpm verify` ногоон (код үүссэний дараа; CI мөн `pnpm build`).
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

## Хэзээ ч бүү

- Frontend код (React, хуудас, камер) энэ repo-д нэм. Frontend-д хэрэгтэй зүйл API хариунд л орно.
- Эрх, үнэ, лимит, төлбөрийн төлөв, ирцийг frontend шийднэ гэж найд. Backend л шийднэ.
- Verify.MN буцах URL-ийг төлбөрийн баталгаа гэж үз.
- Бодит захиалагчийн мэдээлэл, тасалбарын холбоос, merchant түлхүүрийг repo, тест, log-д оруул.
- `TODO`, хоосон handler, хуурамч хариуг «дууссан» гэж тайлагна.
