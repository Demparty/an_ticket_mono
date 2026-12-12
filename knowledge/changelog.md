# Хийгдсэн ажлын log

Өдөр бүр юу хийгдсэнийг бүлэглэсэн тэмдэглэл. Шинэ нь дээрээ. Дэлгэрэнгүй нь `git log`-д,
үлдсэн ажил нь [Roadmap](../docs/roadmap.md)-д. Шинэ migration-ыг deploy мөрөнд нэрээр нь бичнэ.

## 2026-12-12

### Борлуулалтгүй production горим (D-47)

- `SALES_ENABLED=false`: Google buyer login/refresh, шинэ захиалга, төлбөр болон SMTP2GO-г идэвхгүй болгож,
  staff, EVENT, QR, тайланг ажиллуулна. [Deploy заавар](../docs/DEPLOY-STAFF-OPERATIONS.md) нэмэв; шинэ migration байхгүй.
- Админы өөрийн бүртгэл, сүүлийн идэвхтэй админ, EVENT-ийн багтаамжийг DB-ээс уншсан UUID-аар шалгадаг болгов.
  Тайлан бодит огноогоор сунгасан графикийн хүрээг шалгадаг, хоосон тоон бүлгүүдийг хязгаарладаг болов.

### Худалдан авагч Google auth шийдвэр (D-45, D-46)

- Худалдан авагч захиалга өгөхдөө зөвхөн Google auth-оор нэвтэрнэ (бүртгэлгүй public урсгал биш). Admin/checker нь
  staff email+нууц үгээр хэвээр, Google auth-гүй. Тасалбарын зочны token холбоос хэвээр public.
- D-46: бүх Google account зөвшөөрнө, buyer session 30 хоног, утасны OTP/SMS шаардахгүй (D-19 формат хэвээр).
  Backend Google гарын үсэг, audience, issuer, хугацааг шалгаж, `sub`-аар buyer-ийг танина. Buyer session staff-ээс
  тусдаа; захиалга үүсгэх, харах, төлөх, нэр оноох API buyer эрх шаардана. Frontend-д `GOOGLE_CLIENT_IDS`-тай
  ижил Web client ID ашиглана; бодит Google sign-in-г deploy орчинд шалгана.
- Deploy: `20261212020000_buyer_google_auth` migration; хуучин захиалгыг Google бүртгэлтэй автоматаар холбохгүй.

### SMTP2GO тасалбарын имэйл + Wire.MN шийдвэр

- Төлбөр баталгаажсаны дараа тасалбарын холбоосыг SMTP2GO (`/v3/email/send`) API-аар илгээх код нэмэв: `Smtp2Go`,
  `TicketEmailService`, `order.ticket_email_sent_at` (migration `20261212010000_order_ticket_email_sent_at`).
  Давхар илгээхгүй; имэйл API алдаа төлбөрийг буцаахгүй, дараагийн paid-path дээр retry боломжтой.
- Env: `SMTP2GO_API_KEY`, `SMTP2GO_SENDER` (prod заавал), optional `SMTP2GO_API_URL`.
- Шийдвэр (D-32 шинэчлэл): Verify.MN Email биш, SMTP2GO. Шийдвэр (D-44): төлбөрийг Verify.MN биш Wire.MN-ээр хийх;
  кодын migration одоогоор хийгдээгүй (`pay-wire-mn` task).

### Нээлтийн үлдэгдэл: pay-orphan, ledger-low

- `pay-orphan` (D-43): баталгаажсан PAID callback-ийн invoice order-той таарахгүй/ payment мөргүй тохиолдлыг
  `orphan_payment`-д бүртгэнэ (migration `20261212000000_orphan_payment`), reconciliation/report-д харуулна; захиалга/тасалбар
  өөрчлөхгүй.
- `ledger-low`: prod-д `VERIFY_WEBHOOK_SECRET` ≥32 тэмдэгт; signed callback Verify.MN lookup 5 минутын dedupe;
  check-in scope 404 body parse-аас өмнө; check-in title-ууд message catalog-д; seat тоолол `seatCounts()`-д нэгтгэсэн.

### Нээлтийн өмнөх үлдэгдлийг бүртгэв

- `docs/tasks.json`-д нээлтийн үлдсэн ажлууд бүртгэгдсэн; кодоор хаагдсан нь `pay-orphan`, `ledger-low`, `p4-email`.
  Хүлээгдэж буй: `pay-wire-mn` (Wire.MN migration), `frontend-notify`, `deploy-prep`, `launch-verify-mn`, `decide-8-6-8-7`, `retention-job`.

### Агентын тохиргооны цэгцлэлт (`agent-config`)

- `.agents/skills/` skill-ийн ганц гэр: `.windsurf/skills` ч `.claude/skills` шиг түүн рүү заасан нэг symlink, git-д.
  Vendored `prisma-*` ignore `.agents/skills/.gitignore`-д. Napkin-ий sandbox сургамжууд `an-ticket-pre-push`-ийн
  «Claude Code sandbox» хэсэгт; prisma skill хуучин schema-г `git show origin/main:`-оос авна. Architecture-ийн Repo
  хүснэгтэд `AGENTS.md`, `.agents/`, `.clean/`, napkin мөр. Код, migration, env өөрчлөгдөөгүй.

## 2026-12-11

### Бүтэн review-ийн засвар (`review-cleanup`)

- Ачааллын үед transaction хугацаандаа багтахгүй бол `503 busy` (`Retry-After: 2`); transaction 10 с хүлээж, 15 с
  ажиллана, pool 20. `Problem.code` ба `errors[].code` гэрээнд enum (каталогтой тестээр тулгана); `400`/`413`/`415`/`503`
  нийтлэг хариу гэрээнд. Хуучирсан refresh token refresh хийхэд устна. Mermaid-ийн үхсэн код, давхар status жагсаалт,
  `Retry-After` тооцоо, 17 илүү `export` хасагдав. Deploy: migration `20261211100000_job_indexes`, env шинэ байхгүй.

### Аюулгүй байдлын шийдвэрүүд (D-42, `sec-hardening`)

- Нэвтрэлт: нэг хаяг бүх и-мэйлээр 15 минутад 20 алдвал `429`. Захиалга: нэг хаяг (IPv6 /64)-ийн EVENT дэх хүчинтэй
  нөөц `buyerLimit`-ээс хэтрэхгүй (`429`). IP-г HMAC-аар хадгална (`TICKET_TOKEN_SECRET`). Тулгалт шаардсан төлбөр
  `error` log `reconciliation_needed:`. `unzipper`, `effect` override; CI-д `pnpm audit --audit-level high`.
  README-д proxy-ийн хязгаарын жишээ. Deploy: migration `20261211090000_address_keys` (`login_failure` хоосолно), env шинэ байхгүй.

### Ledger cleanup

- Модулийн импортын чиглэлийг ESLint барина (L1). Текстэн талбарт NUL `422 invalid_format` (өмнө нь `500`).
  `PATCH /staff/{id}`: сүүлийн идэвхтэй админыг `409 last_admin`. Нэвтрэх үед тухайн ажилтны үхсэн session устгагдана.
  Migration, env байхгүй.

### Frontend-д гэрээ мэдэгдсэн (`p2`…`p6-openapi`)

- 2–6-р үеийн route, `Referrer-Policy: no-referrer`, check-in-ийн `scanId`, тайлангийн шүүлтүүрийн утга, `422
  out_of_range` өөрчлөлтийг frontend-д мэдэгдэв. Үлдсэн ганц ажил `p4-email` (D-32).

### Орлого = бодитоор орсон дүн (D-41)

- Тайлангийн `sales.revenue` ба графикийн орлого төлбөрийн `paidAmount`-аас; гараар олгосон захиалга нэхэмжилснээс
  өөр дүнтэй байж болно. Migration, env байхгүй.

### Админ тайлан ба Excel (`p6-openapi`, `p6-schema`, `p6-report`, `p6-excel`)

- `GET /events/{eventId}/report`: §6-ийн үзүүлэлт, борлуулалтын график (`bucket=day|hour`, хоосон нь 0), тасалбарын
  тооны тархалт, одоогийн үлдэгдэл, ирц (хувь нэг оронтой, олголтгүй бол null), тулгалт. `from`/`to` Улаанбаатарын
  огноо (D-38). `.../orders` (хайлт, хуудаслалт), `.../tickets` (ирц, шалгагч), `.../report.xlsx` (дөрвөн sheet).
  Бүгд зөвхөн admin.
- `order.sold_at`: `markPaid` бүх замд бөглөнө; борлуулалт энэ цагаар (D-39).
- Шинэ хамаарал `exceljs` (D-40).
- Deploy: migration `20261211080000_order_sold_at` (CHECK `order_sold_at_when_paid`; production-д paid захиалга
  байхгүй тул backfill хэрэггүй). Env байхгүй.

### Үүдний QR шалгалт (`p5-openapi`, `p5-schema`, `p5-checkin`)

- `POST /events/{eventId}/check-ins` `{code, scanId}`: QR-ийн текст эсвэл token-ийг шалгаж нэг удаа нэвтрүүлнэ (D-36).
  Үр дүн `200`: `admitted`, `already_used` (анхны цагтай), `invalid`, `wrong_event`, `not_open` (эхлэхээс 6 цагийн
  өмнө, D-37), Монгол `title`-тай. Зэрэг уншилт нэг нэвтрэлт; ижил `scanId`-ийн давталт анхны `admitted`-ийг буцаана.
  Шалгагч зөвхөн томилогдсон EVENT-д (бусад `404`), admin бүгдэд.
- Захиалгын ба зочны хуудасны `usedAt` бөглөгдөнө; нэвтэрсэн тасалбарын нэр засахад `409 ticket_used`.
- Deploy: migration `20261211070000_ticket_check_in` (`ticket`-д `used_at`, `used_by`, `scan_id`, CHECK
  `ticket_use_fields`). Env байхгүй.

### Оролцогчийн нэр (`p4-names`)

- `PUT /public/orders/{token}/tickets/{ticketId}/name`: захиалгын холбоосоор өөрийн тасалбарт нэр оноож засна, `null`
  арилгана (D-31). Өөр захиалгын тасалбар, зочны холбоос, төлөгдөөгүй захиалга `404`; хоосон эсвэл 100-аас урт `422`.
  Нэр захиалгын ба зочны хуудсанд харагдана. Migration, env байхгүй.

### Тасалбарын хуудас ба зочны холбоос (`p4-view`)

- `GET /public/orders/{token}`-ийн `tickets`: paid үед тасалбар бүрийн дугаар (`0001`…), QR текст
  (`<PUBLIC_WEB_URL>/t/<token>`), нэр. `GET /public/tickets/{token}`: зөвхөн тэр нэг тасалбар ба EVENT.
- Token = тасалбарын id + HMAC (`TicketLinks`, D-35); DB-д хадгалахгүй, хуурамч эсвэл өөрчилсөн token `404`.
- Шинэ env: `TICKET_TOKEN_SECRET` (≥ 32 тэмдэгт), `PUBLIC_WEB_URL` (https); хоёулаа production-д заавал.

### Тасалбар олгох (`p4-issue`)

- `src/tickets/`: `TicketsService.issue` захиалгын суудал бүрт EVENT доторх дараагийн дугаартай тасалбар үүсгэнэ.
  `orders.markPaid` (callback, job, хоцорсон төлбөр, гараар олгох бүгд үүгээр) зарсан даруйдаа EVENT-ийн түгжээн дор,
  тэр transaction-д дуудна (D-33). Migration, env байхгүй.

### Тасалбарын хүснэгт (`p4-schema`)

- `ticket`: захиалга ба EVENT (нийлмэл FK-аар захиалгынхтайгаа ижил EVENT), EVENT доторх дугаар (unique, ≥ 1),
  оролцогчийн нэр (NULL эсвэл trim хийсэн 1–100). Тасалбартай захиалгыг устгахгүй; token хадгалахгүй (D-35).
- Deploy: migration `20261211060000_tickets`.

### 4-р үеийн төлөвлөгөө ба гэрээ (`p4-openapi`)

- Шийдвэр D-31…D-35: оролцогчийн нэр (§8.3 хаагдав), и-мэйл Verify.MN-ийн хариуг хүлээнэ, тасалбар төлбөртэй нэг
  transaction-д, EVENT доторх дугаар ба QR = тасалбарын хуудасны URL, token-ийг HMAC-аар (DB-д хадгалахгүй).
- `tasks.json`: p4-openapi, p4-schema, p4-issue, p4-view, p4-names, p4-email (хүлээгдэж буй).
- OpenAPI: «Тасалбар» хэсэг, `Order.tickets`, `GET /public/tickets/{token}`,
  `PUT /public/orders/{token}/tickets/{ticketId}/name`.

### Админы тулгалт (`p3-reconcile`)

- `GET /payments/reconciliation`, `POST /payments/{id}/issue`, `POST /payments/{id}/refund-mark` (зөвхөн admin):
  `mismatch` төлбөрийг шалтгаантай нэг удаа шийднэ. «Гараар олгох» зөвхөн суудал шалгана (`409 sold_out`), утасны
  лимитийг давж болно (D-30); «буцаалт хийсэн» захиалгад хүрэхгүй. Хоёр админ зэрэг шийдвэл нэг нь `409 payment_resolved`.
- Төлбөрийн төлөвт `issued_manually`, `refund_marked`; хэн, хэзээ, шалтгаан төлбөрийн мөрөнд CHECK-тэй.
- Deploy: migration `20261211050000_payment_resolution`.

### Нөөц дуусгах job (`p3-expiry`)

- `HoldExpiry` (`main.ts`-ээс эхэлнэ, минут тутам): хугацаа нь дууссан `reserved` захиалгыг (нэг удаад 100)
  Verify.MN-тэй тулгана. Нэхэмжлэхгүй, `OPEN`/`EXPIRED` эсвэл `mismatch` бол `expired`; `PAID` бол callback-тай
  ижил замаар бүртгэнэ (D-26). Verify.MN хариулахгүй бол `reserved` хэвээр, дараагийн минутад дахин.
- Олон instance дээр аюулгүй: бичилт бүр төлөвөөр хамгаалагдсан. Migration, шинэ env байхгүй.

### Төлбөрийн callback (`p3-callback`)

- `GET /payments/verify-mn/callback`: `x-verify-signature`-ийг `VERIFY_WEBHOOK_SECRET`-ээр (солих үед таслалаар
  хэд хэдэн) шалгаж, буруу эсвэл 5 минутаас хуучин бол `401 invalid_signature`. Дараа нь Verify.MN-ээс нэхэмжлэхийг
  дахин асууж, зөвхөн `PAID` бол бүртгэнэ; query-ийн дүн, төлөвт итгэхгүй.
- Дүн таарч нөөц хүчинтэй бол захиалга `paid`; нөөц дууссан ч суудал, утасны лимит хүрэлцвэл мөн `paid` (D-26);
  эс бөгөөс төлбөр `mismatch`, захиалга хэвээр. Давтан ба зэрэг callback нэг л удаа бүртгэгдэнэ.
- Шинэ env: `VERIFY_WEBHOOK_SECRET` (production-д заавал). Migration байхгүй.

### Агентын заавар (deepseek-harness-аас)

- `.agents/skills/` шинэ төслийн skill: `an-ticket-pre-push` (verify, migration, push, CI log), `an-ticket-pr`
  (PR бичих, CI хүлээх, зөвшөөрөлтэй merge), `an-ticket-e2e` (зэрэг хүсэлт, цаг, fake API). `an-ticket-prisma`-ийн
  migration алхам бодит практикт (`migrate diff`) нийцэв. `.claude/skills` → `.agents/skills` symlink git-д.
- `CLAUDE.md`: хуучирсан төлөвийн мөр хасагдаж, skill-үүд газрын зурагт орсон.
- `.clean/` хяналт: ledger-ийн нээлттэй ажлууд «Active work»-д буцав (L1 хугацаа хэтэрсэн); D-08 ба D-20-ийн
  QPay хугацааны хэсэг «Орлогдсон» руу (→ D-24, D-25, D-26); D-03, `context.json`, architecture-ийн төлөв кодтой нийцэв.

### QPay нэхэмжлэх (`p3-invoice`)

- `src/payments/`: `POST /public/orders/{token}/payment` Verify.MN-ээс захиалгын дүнгээр нэхэмжлэх үүсгэнэ
  (`Idempotency-Key` = захиалгын id), дараагийн дуудлагад хадгалсныг буцаана. Төлөгдсөн эсвэл нөөц нь дууссан
  захиалгад `409 order_not_payable`; Verify.MN унавал `502`, захиалга хэвээр.
- Шинэ env: `VERIFY_API_KEY`, `VERIFY_API_URL`, `PUBLIC_API_URL` (production-д түлхүүр ба https хаяг заавал).
- E2E: нөөцийн хугацааг 1 мс-ээр ухраадаг тестүүд миллисекунд шилжихэд CHECK-д унадаг байсныг засав.

### Төлбөрийн хүснэгт (`p3-schema`)

- `payment`: захиалга бүрт нэг Verify.MN нэхэмжлэх (`invoice_id` unique), дүн, төлөв (`pending`/`paid`/`mismatch`),
  QR, банкны холбоос, нэхэмжлэх дуусах цаг, баталгаажсан дүн ба цаг. CHECK: `paid` бол дүн таарна, баталгаажаагүй бол
  төлсөн дүн, цаг хоосон. Төлбөртэй захиалгыг устгахгүй.
- Deploy: migration `20261211040000_payments`.

### 3-р үеийн API гэрээ (`p3-openapi`)

- `openapi.yaml`: `POST /public/orders/{token}/payment` (Verify.MN QPay нэхэмжлэх: QR, банкны холбоос; давтан
  дуудвал ижил нэхэмжлэх), `GET /payments/verify-mn/callback` (Verify.MN-ийн мэдэгдэл, HMAC). Шинэ таг «Төлбөр».
- Шинэ алдааны код: `order_not_payable` (409), `invalid_signature` (401); Verify.MN унавал `502 upstream_unavailable`.

### Багтаамжийн доод хязгаар (`p2-expiry`)

- `PATCH /events/{id}`: `capacity`-г төлсөн + хүчинтэй нөөцийн нийлбэрээс доош бууруулбал `422 out_of_range`
  (`params.min`); хугацаа дууссан нөөц тоологдохгүй. EVENT-ийн мөрийн түгжээ захиалгатай давхцахаас сэргийлнэ.
- Суудлын тоолол `src/events/services/seats.ts`-д шилжив (orders ба events хоёулаа ашиглана).
- Лимитээс их тоо хүсвэл одоо `422 out_of_range {min, max}` (§2.2); IP лимит зэрэг хүсэлтэд ч 5-аас хэтрэхгүй.

### Захиалга үүсгэх (`p2-order`, `p2-status`)

- `src/orders/`: `GET /public/events` (эхлээгүй EVENT, яг сул суудал), `POST /public/events/{id}/orders`
  (15 минутын нөөц, бүхэлд нь эсвэл огт үгүй), `GET /public/orders/{token}` (утас, и-мэйл далдалсан).
- EVENT-ийн мөрийг түгжиж суудал ба утасны лимитийг (төлсөн + хүчинтэй нөөц) шалгана; зэрэг 12 хүсэлтэд сүүлийн 10
  суудал хэтрэхгүйг e2e баталсан. Хугацаа дууссан нөөц суудал, лимитэд тоологдохгүй.
- IP тус бүр 10 минутад 5 захиалга (D-22); `TRUST_PROXY` env шинээр (production-д proxy-ийн тоог тохируулна).

### Захиалгын хүснэгт (`p2-schema`)

- `order`: EVENT, овог, нэр, и-мэйл, хэвшүүлсэн утас, тоо, нэгж үнэ, дүн, төлөв (`reserved`/`paid`/`expired`),
  нөөц дуусах цаг, хувийн token-ий hash, IP-ийн hash. CHECK: тоо ≥ 1, дүн = тоо × үнэ, утас 8 орон, и-мэйл жижиг
  үсгээр, нэр хоосон биш. Захиалгатай EVENT-ийг устгахгүй (`409 event_in_use`).
- Deploy: migration `20261211030000_orders`.

### 2-р үеийн API гэрээ (`p2-openapi`)

- `openapi.yaml`: нийтийн EVENT (`/public/events`), захиалга үүсгэх (`POST /public/events/{eventId}/orders`),
  хувийн холбоосоор төлөв (`/public/orders/{token}`). Frontend энэ гэрээгээр захиалгын хуудсаа эхэлж болно.
- Шинэ алдааны код: `sales_not_open`, `sales_closed`, `sold_out`, `buyer_limit_reached` (D-21).

### Swagger-оор локалд шалгасан засвар

- Локал DB дээр Swagger-оор нэвтрэх, EVENT үүсгэх, D-18-ийн алдаа, дээд тооны түүхийг шалгав.
- Token-ий хугацаа, ажилтны `createdAt` одоо `+08:00`-аар буцна; `must_be_after` / `must_not_be_after` мессеж талбарын
  англи нэрийн оронд Монгол нэр («EVENT эхлэх цаг») хэлнэ; тоймд офсетгүй цагийн код `date_expected` болов.

### §8.1, §8.2 шийдэгдэв

- Хэрэглэгчийн шийдвэр D-19: нэг худалдан авагчийг хэвшүүлсэн утасны дугаараар танина (хүний дээд тоо дугаарт).
- Хэрэглэгчийн шийдвэр D-20: суудлын түр нөөц 15 минут, QPay нэхэмжлэхтэй ижил. 2-р үе эхлэхэд бэлэн.

### EVENT тохиргоо (`p1-event`)

- `src/events/`: EVENT үүсгэх, жагсаах, өөрчлөх, устгах; цагийг Улаанбаатарын цагаар (`+08:00`) буцаана.
- Дүрэм (D-07, D-18): хаах цаг нээхээс хойш, EVENT эхлэхээс хойш биш; хүний дээд тоо 1-ээс багтаамж хүртэл
  (анхдагч 20, тиймээс 20-оос бага багтаамжтай EVENT-д лимитийг заавал өгнө); PATCH-ийг үлдэх утгуудтай хамт шалгана.
- Хүний дээд тооны өөрчлөлт мөр түгжээтэй нэг transaction-д түүхэнд бичигдэнэ (§8.8); түүхтэй EVENT-ийг устгахгүй.
- Шалгагчийн томилгоо; шалгагч томилогдоогүй EVENT-ийг 404-өөр харахгүй. `test/authorization.e2e-spec.ts` нь
  `openapi.yaml`-ийн operation бүрийг x-permission-оор шалгана.
- Багтаамжийг борлуулсан тооноос доош бууруулах дүрэм 2-р үеийн захиалгатай хамт ирнэ.
- Deploy: migration `20261211020000_event_sales_before_start` (CHECK `sales_close_at <= starts_at`).

### Ажилтны нэвтрэлт (`p1-auth`)

- `src/auth/`: argon2id нууц үг, 15 минутын EdDSA access token, нэг удаагийн refresh token (SHA-256-аар хадгална,
  дахин ирвэл session бүхэлдээ хаагдана), 7 хоногийн идэвхгүй ба 30 хоногийн дээд хугацаатай session.
- Бүх route нэвтрэлт шаардана (`@Public()` нь health, version, login, refresh); `@Roles('admin')` нь `/staff`.
- И-мэйл тус бүрт 15 минутад 5 алдаа бол `429` (`Retry-After`); и-мэйлийг hash-аар л хадгална.
- Эхний админ: `pnpm build && pnpm seed` (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`). `JWT_PRIVATE_KEY` заавал.
- Deploy: migration `20261211010000_staff_sessions` (`staff.disabled_at`, `staff_session`, `refresh_token`, `login_failure`).

### 1-р үеийн API гэрээ (`p1-openapi`)

- `openapi/openapi.yaml`: нэвтрэлт (`/auth/*`, `/me`), ажилтан (`/staff`), EVENT (`/events`, хүний дээд тооны
  түүх, шалгагчийн томилгоо). Код дараагийн ажлуудад (`p1-auth`, `p1-event`) ирнэ; frontend энэ гэрээгээр эхэлж болно.
- Хэрэглэгчийн шийдвэр D-18: захиалгын цонх EVENT эхлэхээс өмнө хаагдана (хаах цаг ≤ эхлэх цаг).
- Хэрэглэгчийн шийдвэр D-17: 15 минутын JWT ба нэг удаагийн refresh token; эхний админ seed-ээр, бусдыг админ үүсгэнэ.

### Эхний schema (`p1-schema`)

- Хэрэглэгчийн шийдвэр: хүснэгт өөрийн үетэйгээ ирнэ (D-16); үнийг EVENT бүрт тохируулна, анхдагч 100,000 ₮ (D-06, §2.3).
- 1-р үеийн хүснэгт: `event`, `staff`, `event_assignment`, `event_buyer_limit_change`. Багтаамж, захиалгын цонх,
  хүний дээд тоо, үнэ, и-мэйлийн дүрэм CHECK constraint-оор хамгаалагдаж, `test/schema.e2e-spec.ts` шалгана.
- Deploy: migration `20261211000000_events_staff` (PostgreSQL 17 дээр `uuidv7()` функцийг мөн үүсгэнэ).

### Хүний дээд тоог өөрчлөх (§8.8 шийдэгдэв)

- Хэрэглэгчийн шийдвэр: дээд тоог борлуулалтын үед ч өөрчилж болно, зөвхөн шинэ захиалгад үйлчилнэ; бууруулахад
  үүссэн захиалга цуцлагдахгүй. Өөрчлөлт бүр хэн, хэзээ, хуучин ба шинэ утгатай бүртгэгдэнэ.
- `p1-schema`, `p1-event` ажилд нэмэгдэв; 2-р үе одоо зөвхөн §8.1, §8.2-оос хамаарна.

### Swagger docs сайт (`p1-docs`)

- `/api/docs`: `openapi.yaml`-ийг `an_erp_backend`-ийн загвараар харуулна; бүлэг бүрийн гэрээг JSON-оор татна
  (`/api/docs-json/<module>`), `docs/README.md`-д бүртгэсэн баримтууд guide болж харагдана.
- Production-д `API_DOCS=on`-гүй бол унтраастай. Шинэ dependency: `@nestjs/swagger`, `js-yaml`.
- Deploy: migration байхгүй. Шинэ env (заавал биш): `API_DOCS`.

### Төслийн мэдлэг ба skill-ийн чиглэл

- `.clean/` дахин зохион байгуулагдав: шийдвэрүүд D-01…D-15, модулийн хүснэгт хэрэгжсэн эсэхтэй.
- Skill-ийн чиглэл (D-15): хөгжүүлэлт `ecc:*`, review `ponytail` + `mattpocock-skills`, судалгаа `mattpocock-skills`,
  Swagger docs UI `ui-ux-pro-max`. Prisma 7-ийн төслийн skill `.agents/skills/an-ticket-prisma/`, PR template нэмэгдэв.

### Хүний дээд тоо EVENT бүрт тохируулагдана

- Хэрэглэгчийн шийдвэр: нэг хүний авах тасалбарын дээд тоог EVENT үүсгэгч (админ) тохируулна, анхдагч 20.
  Бизнесийн дүрэм §2, төлөвлөгөө, `.clean/decisions.md`, `p1-event` ажил шинэчлэгдэв; өөрчлөх үеийн зан төлөв §8.8-д санал.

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
