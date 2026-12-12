# Архитектур

Одоогийн repo ба модулийн хил. «Хэрэгжсэн» багана кодтой тулгагдсан; ⬜ модуль бол төлөвлөсөн хил.
Модуль нэмэх, зөөхөд энэ файлыг тэр PR-д шинэчилнэ. Шийдвэрийн шалтгаан [decisions.md](decisions.md)-д.

## Repo

| Зам | Эзэмшил |
|---|---|
| `src/main.ts`, `src/app.setup.ts`, `src/app.env.ts`, `src/app.module.ts` | Асаах: env шалгалт, middleware, CORS, `TRUST_PROXY`, `/v1` prefix, алдааны filter. `configureApp` main ба e2e хоёуланд нэг |
| `src/<module>/` | NestJS feature module: `controllers/`, `services/`, `dto/`; дүрэм ба `*.module.ts` модулийн root-д |
| `src/platform/` | Бизнес модуль нэрлэхгүй framework glue (доор) |
| `src/docs/` | `/api/docs` Swagger сайт (D-14): `openapi.yaml` ба `docs/README.md`-ийн guide-ийг харуулна; `main.ts` холбоно, `app.env.ts` `API_DOCS`-ийг шалгана; бизнес модуль нэрлэхгүй |
| `src/generated/` | `pnpm prisma:generate`-ийн гаралт; git-д орохгүй, гараар засахгүй |
| `prisma/` | Schema, forward-only migration |
| `openapi/openapi.yaml` | `/v1` гэрээ; кодоос өмнө өөрчлөгдөнө |
| `test/` | e2e (бодит PostgreSQL, `_test` нэртэй DB): `app.ts` (тестийн app), `env.ts`, `global-setup.ts` (migrate + drift шалгалт) |
| `docs/` | Төлөвлөгөө, бизнесийн дүрэм, roadmap, tasks |
| `knowledge/` | Changelog, гадны эх сурвалжийн wiki |
| `.github/workflows/ci.yml` | PostgreSQL 17 дээр `pnpm verify`, `pnpm build` |
| `AGENTS.md` → `CLAUDE.md` | Агентын газрын зураг, нэг файл (symlink); дүрэм энд биш, `.clean/`, `docs/`, skill-д |
| `.agents/skills/` | Агентын skill-ийн ганц гэр: `an-ticket-*` (git-д), vendored `prisma-*` (`skills-lock.json`, ignore). `.claude/skills`, `.windsurf/skills` нь symlink |
| `.clean/` | Кодын дүрэм, шийдвэр (D-xx), ledger, модулийн хил ([README](README.md)) |
| `.claude/napkin.md` | Хувийн ноорог (ignore); хоёр дахь удаа хэрэг болсон сургамж skill эсвэл `CLAUDE.md` руу |

### `src/platform/`

| Хавтас | Агуулга |
|---|---|
| `database/` | `PrismaService` (UTC session, асахдаа холбогдоно) |
| `http/` | `request-id.ts` (`X-Request-Id`); `client-ip.ts` (дуудагчийн хаяг, IPv6 /64, HMAC түлхүүр `IpKeys`, D-42); `principal.ts` (`@Public`, `@Roles`, `@CurrentPrincipal`); `buyer-principal.ts` (`@BuyerAuth`, `@CurrentBuyer`); guard нь `auth`-д |
| `input/` | `body.ts` (`fieldOf`, текст, boolean, enum, бүхэл тоо, офсеттэй цаг); модулийн `dto/` эдгээрээр parse хийнэ |
| `online-sales.ts` | `SALES_ENABLED` тохиргоо ба борлуулалт түр зогссон route-ийн хариу (D-47) |
| `time/` | `ulaanbaatar.ts` (цагийг `+08:00`-аар буцаах) |
| `crypto/` | `sha256.ts` (token, и-мэйлийг hash-аар хадгалах); `server-secret.ts` (`TICKET_TOKEN_SECRET`: тасалбарын холбоос ба IP түлхүүр) |
| `problems/` | `Problem`, `ProblemFilter`, Монгол каталог `messages.mn.json` |

## Модулиуд (импортын чиглэл дээрээс доош)

| Модуль | Хариуцлага | Хамаарал | Хэрэгжсэн |
|---|---|---|---|
| `platform` | framework glue | — | ✅ |
| `health` | `/health`, `/version` | platform | ✅ |
| `docs` | `/api/docs` сайт, бүлгээр татах гэрээ, guide | platform (`main.ts`, `app.env.ts` л дууддаг) | ✅ |
| `auth` | ажилтны нэвтрэлт, бүртгэл, глобал guard; `buyer/` нь Google ID token, buyer бүртгэл ба тусдаа 30 хоногийн session (D-45, D-46) | platform | ✅ |
| `events` | EVENT тохиргоо: огноо, багтаамж, захиалгын цонх, үнэ, хүний дээд тоо, түүх, шалгагчийн томилгоо (`staff` хүснэгтээс нэр, үүргийг уншина), суудлын тоолол `seats.ts` (`order` хүснэгтийг уншина; багтаамжийн доод хязгаар, сул суудал) | platform, auth; `order` хүснэгтийг зөвхөн уншина (`seats.ts`) | ✅ 1-р үе |
| `orders` | нийтийн EVENT ба сул суудал, захиалагч таних (утас), нөөц, хүний лимит, IP хязгаар, захиалгын хувийн холбоос (EVENT-ийн мөрийг `events`-ийн `lockEvent`-ээр түгжинэ); `markPaid` тасалбарыг `tickets`-ээр олгоно, захиалгын хуудас тасалбаруудыг `tickets`-ээс авна, нэр оноох route | platform, events, tickets | ✅ 2-р үе |
| `payments` | Verify.MN QPay нэхэмжлэх (`verify-mn.ts` client: `VERIFY_API_KEY`, `VERIFY_API_URL`; callback хаяг `PUBLIC_API_URL`, гарын үсэг `VERIFY_WEBHOOK_SECRET`), баталгаа тулгах (захиалгыг `orders.markPaid`-аар зарна), нөөц дуусгах job `HoldExpiry` (`orders.lapsedHolds`, `orders.expire`), админы тулгалт (`ReconciliationService`), idempotency, зөрсөн төлбөр | platform, orders | 🟡 3-р үе |
| `tickets` | тасалбар олгох (дуудагчийн transaction-д), QR token (HMAC, D-35), зочны тасалбарын хуудас, оролцогчийн нэр, үүдний QR шалгалт ба нэг удаагийн нэвтрэлт (`ticket` хүснэгтийг эзэмшдэг тул тусдаа `checkin` модуль үүсгээгүй; шалгагчийн scope `events`-ийн `visibleTo`; `event` хүснэгтээс эхлэх цагийг зөвхөн уншина) | platform, events | 🟡 4-р үе, ✅ 5-р үе |
| `delivery` | и-мэйл ажлын төлөв, Verify.MN Email adapter, давталт | platform, tickets | ⬜ 4-р үе |
| `reports` | тайлангийн нэг тооцоолол (`ReportsService`); дэлгэцийн тайлан, жагсаалт, Excel (`exceljs`, D-40) бүгд үүнийг дуудна; `event`, `order`, `ticket`, `payment` хүснэгтийг зөвхөн уншина | platform, tickets (`ticketNumber`) | ✅ 6-р үе |

Доош чиглэсэн импорт л зөвшөөрөгдөнө; цикл үүсгэхгүй. `orders` нь `payments`-ийг нэрлэхгүй: төлбөр
баталгаажихад `payments` нь `orders`-ийн «борлуулалт болгох» үйлдлийг нэг transaction дотор дуудна. `tickets` нь
`orders`-ийг нэрлэхгүй: `orders.markPaid` тасалбарыг тэр transaction-д олгуулна (D-33), тиймээс бүх paid зам үүгээр дамжина.
Verify.MN-ийн HTTP дуудлага, хариуны хэлбэр `payments`, `delivery`-ийн adapter файлаас гарахгүй.
Энэ чиглэлийг `eslint.config.mjs`-ийн `MODULE_DEPENDENCIES` механикаар барина; хүснэгт ба тэр нь хамт өөрчлөгдөнө.

## Frontend-тэй гэрээ

- Холбоос нь зөвхөн `openapi/openapi.yaml`. Frontend backend-ийн код, schema-г импортлохгүй.
- Хариу дэлгэцэд шууд харуулах хэлбэртэй: тооцоолсон дүн, үлдэгдэл, нөөцийн дуусах цаг, QR шалгалтын үр дүнгийн
  код ба Монгол текст, ирцийн хувь («—» тохиолдол орно). Frontend дахин тооцохгүй.
- Алдаа RFC 9457; frontend `code`-оор салбарлана, текстийг parse хийхгүй. `X-Request-Id`, `Retry-After`
  header-ийг CORS-оор уншиж болно.
- Ажилтны token, захиалагч ба тасалбарын холбоосын token log-д бичигдэхгүй.
- QR-ийн агуулга нь таах боломжгүй token агуулсан тасалбарын хуудасны URL (`<PUBLIC_WEB_URL>/t/<token>`, D-34); зургийг
  frontend зурна, token-ийг backend л олгоно. Үүдний шалгалт URL-ийн сүүлийн хэсгийг token гэж уншина.
