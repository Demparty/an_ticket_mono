# Cleanup Ledger

Зөвхөн cleanup ажил энд байна. Бүтээгдэхүүний ажил [roadmap](../docs/roadmap.md)-д, урт хугацааны
шийдвэр [decisions](decisions.md)-д бичигдэнэ. Хаагдсан ажлыг товч мөр болгон үлдээнэ; дэлгэрэнгүй нь
дурдсан commit болон `git log -p -- .clean/ledger.md`-д байна.

## Active work

- **[2026-12-11] Тулгалтын үлдэгдэл (LOW, security review, p3-callback).** Хүчинтэй гарын үсэгтэй callback 5 минут
  дотор давтагдвал pending үед Verify.MN-ийг дахин асууна (хязгааргүй); production-ийн `VERIFY_WEBHOOK_SECRET`-д доод
  урт байхгүй.
- **[2026-12-11] Callback ба reverse proxy (deploy).** Гарын үсэг `req.originalUrl` (хүлээн авсан зам, encode хэвээр
  query) дээр шалгагдана. Proxy замын угтварыг хасах эсвэл query-г дахин encode хийвэл бүх callback `401` болно.
- **[2026-12-11] Үүдний шалгалтын үлдэгдэл (p5-checkin review).** (2) Буруу
  body `422` нь scope-ийн `404`-ээс өмнө гарна; томилгоогүй EVENT-ийг илчлэхгүй ч дараалал гэрээний тайлбартай зөрнө.
  (3) Шалгалтын `title` текст `CheckInService`-д, алдааны текст `messages.mn.json`-д: хоёр газар.
- **[2026-12-11] Тайлангийн үлдэгдэл (p6 review).** (4) Захиалгын тоолол
  `events/seats.ts` ба `reports` (`readCurrent`, sold/held салгасан) хоёр газар: дүрэм өөрчлөгдвөл хоёуланг нь.
  (5) Excel «Тасалбар» нь зарагдсан өдрөөр, `/tickets` нэвтэрсэн өдрөөр шүүнэ (гэрээнд бичсэн); frontend-д хэлэх.
- **[2026-12-11] Хаягийн хязгаарын үлдэгдэл (LOW, D-42 review).** `TRUST_PROXY` бодит proxy-оос их бол
  `X-Forwarded-For`-ийг хэрэглэгч бичих тул хаягийн хязгаар тойрогдоно: deploy-д proxy-ийн тоог яг тааруулна.
  Hex хэлбэрийн IPv4-mapped (`::ffff:7f00:1`) /64 гэж тоологдоно (Node цэгтэй хэлбэрээр өгдөг). Нэг /64 эсвэл CGNAT-ийн
  ард халдагч админы нэвтрэлтийг 15 минут хааж чадна (D-42-оор хүлээн зөвшөөрсөн).
- **[2026-12-11] Бүртгэлгүй төлбөр (MEDIUM, бүтэн review; дараагийн PR).** Хаягдсан хоёр дахь нэхэмжлэх төлөгдвөл,
  эсвэл Verify.MN нэхэмжлэх үүсгэсний дараа `payment.create` унавал мөнгө тулгалтад гарахгүй (зөвхөн log эсвэл чимээгүй
  `404`); сүүлийнх нь job Verify.MN-ийг асуулгүй дуусгана. Шийдэл: `orphan_payment` хүснэгт, тулгалт ба Excel-д.
- **[2026-12-11] Бүтэн review-ийн хойшлуулсан зүйл.** `@nestjs/config` ба oxlint-ийг хасах (хамаарал, tooling; ашиг бага).
  `heldSeats` (orders) ба `seatsTaken` (events/seats.ts) давхар (ledger-ийн тоолол мөртэй хамт засна). Docs-ийн `METHODS`
  ба `HTTP_METHODS` (`module-parameters.ts`, `setup-docs.ts`) нэгтгэвэл импортын цикл. `MAX_TOKEN_LENGTH` хоёр өөр token
  тул тусдаа. `GET /v1/version` `GIT_SHA`-г нийтэд өгнө (proxy-д нууж болно). Хүснэгт хоорондын инвариант (paid ⇔
  payment, тасалбарын тоо) зөвхөн кодоор (D-05). Тайлангийн жагсаалт OFFSET-оор (admin, `MAX_PAGE`-ээр хязгаартай).
- **[2026-12-11] `pnpm audit` moderate/low.** `uuid` <11.1.1 ба `glob` ≤14.0.5 (`exceljs`-ээр), `minimatch`
  (`@nestjs/cli`). Засвар нь major шилжилт; CI зөвхөн high-д унана. Эх хамаарал засвар гаргавал override-гүй шинэчилнэ.

## Completed

- **2026-12-11 — Аюулгүй байдлын шийдвэрүүд (D-42)** on `fix/security-hardening`: нэвтрэлтийн IP хязгаар; суудал
  барихад хаягийн нөөцийн дээд хэмжээ (IPv6 /64); `ip_key` HMAC; тулгалтын `error` log; `unzipper`, `effect`
  override ба CI audit; нийтийн ба төлбөрийн route-ийн хязгаар proxy-д (README). Хүлээн зөвшөөрсөн: утасны oracle
  (D-21), check-in/Excel rate limit, Excel санах ойд, 3 секундын дүрэм.

- **2026-12-11 — Ledger cleanup** on `fix/ledger-cleanup`: L1 импортын чиглэл ESLint `no-restricted-imports`-оор
  (`eslint.config.mjs`, санаатай зөрчлөөр улайлгаж шалгав); текстэн талбарт NUL → 422; сүүлийн идэвхтэй админ
  (`409 last_admin`, админ мөрүүдийг түгжинэ); үхсэн session нэвтрэх үед устгагдана; 5, 6-р үеийн тестийн цоорхой.

- **2026-12-11 — `.clean/` дахин зохион байгуулалт** on `docs/per-event-buyer-limit`: decisions дугаартай (D-01…D-14),
  орлогдсон шийдвэр тусдаа; architecture кодтой тулгагдсан (хэрэгжсэн ✅ / төлөвлөсөн ⬜, `src/platform/` бүтэц);
  суурь бүтцээр гаргасан платформын шийдвэрүүд (RFC 9457, CORS, `x-permission`, docs UI/rate limit/outbox хойшлуулсан) бичигдэв.
