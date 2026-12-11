# Cleanup Ledger

Зөвхөн cleanup ажил энд байна. Бүтээгдэхүүний ажил [roadmap](../docs/roadmap.md)-д, урт хугацааны
шийдвэр [decisions](decisions.md)-д бичигдэнэ. Хаагдсан ажлыг товч мөр болгон үлдээнэ; дэлгэрэнгүй нь
дурдсан commit болон `git log -p -- .clean/ledger.md`-д байна.

## Active work

- **[2026-12-11] Нэвтрэлтийн IP хязгаар (security review, MEDIUM).** Throttle нь зөвхөн и-мэйлээр: админы и-мэйлийг
  мэдэх хүн 15 минут тутам 5 буруу оролдлогоор түгжиж чадна; олон и-мэйлээр зэрэг илгээвэл argon2 ачаалал хязгааргүй.
  Production-ийн reverse proxy-д `/v1/auth/*`-д IP-ийн хязгаар тавих, эсвэл app-д нэмэх (dependency бол хэрэглэгчээс асууна).
- **[2026-12-11] Суудал барих (security review, HIGH, p2-order).** Утас OTP-гүй тул шинэ дугаар бүрээр лимит
  тойрч, IP солих (IPv6 /64) замаар 15 минут тутам бүх суудлыг барьж болно. Сонголт: утсыг SMS-ээр батлах,
  IPv6-г /64-өөр түлхүүрлэх, EVENT эсвэл IP-д идэвхтэй нөөцийн дээд хэмжээ. Бизнесийн шийдвэр тул хэрэглэгчээс асууна.
- **[2026-12-11] Нийтийн endpoint-ийн ачаалал (MEDIUM).** Татгалзсан POST (409/404) IP-д тоологдохгүй ч EVENT-ийн
  түгжээ авдаг; `GET /public/*`-д (`/public/tickets/{token}` орно) хязгаар, хуудаслалт байхгүй. Reverse proxy-д IP хязгаар эсвэл transaction timeout.
- **[2026-12-11] `ip_key`-ийн давсгүй SHA-256 (LOW).** IPv4 2^32 тул буцаан тайлж болно; серверийн түлхүүртэй HMAC.
- **[2026-12-11] Утасны oracle (LOW).** `buyer_limit_reached`-ийн `params.remaining` (D-21) нь дугаараар захиалга
  байгаа эсэхийг харуулна. D-21-ийн шийдвэр; өөрчлөх бол хэрэглэгчээс асууна.
- **[2026-12-11] Төлбөрийн route-ийн хязгаар (security review, p3-invoice).** `POST /public/orders/{token}/payment`
  IP, token-оор хязгааргүй; захиалга тутам Verify.MN-д нэг нэхэмжлэх (Idempotency-Key) тул зардал хязгаартай, гэхдээ
  дуудлагын тоо хязгааргүй. Reverse proxy-д IP хязгаар эсвэл app-д per-token single-flight.
- **[2026-12-11] Тулгалтын дохио (MEDIUM, security review, p3-callback).** `mismatch` төлбөр болон захиалгын
  өөр нэхэмжлэх төлөгдсөн нь одоохондоо зөвхөн `warn` log («needs reconciliation»). `p3-reconcile` гартал энэ мөрөнд
  alert тавина. Мөн: хүчинтэй гарын үсэгтэй callback 5 минут дотор давтагдвал pending үед Verify.MN-ийг дахин асууна
  (хязгааргүй); production-ийн `VERIFY_WEBHOOK_SECRET`-д доод урт байхгүй (LOW).
- **[2026-12-11] Нэхэмжлэх асуух 3 секундын дүрэм (LOW, security review, p3-expiry).** Callback ба expiry job нэг
  нэхэмжлэхийг 3 секунд дотор хоёуланг нь асууж болно; Verify.MN татгалзвал 502 → дараагийн минутад дахин. Олон instance
  нэг нэхэмжлэхийг давхар асууна. Давтамж нэмэгдвэл invoice тутамд сүүлд асуусан цагийг хадгална.
- **[2026-12-11] Callback ба reverse proxy (deploy).** Гарын үсэг `req.originalUrl` (хүлээн авсан зам, encode хэвээр
  query) дээр шалгагдана. Proxy замын угтварыг хасах эсвэл query-г дахин encode хийвэл бүх callback `401` болно.
- **[2026-12-11] Үүдний шалгалтын үлдэгдэл (p5-checkin review).** (2) Буруу
  body `422` нь scope-ийн `404`-ээс өмнө гарна; томилгоогүй EVENT-ийг илчлэхгүй ч дараалал гэрээний тайлбартай зөрнө.
  (3) Шалгалтын `title` текст `CheckInService`-д, алдааны текст `messages.mn.json`-д: хоёр газар. (4) Check-in route-д
  rate limit байхгүй (D-14 хойшилсон; зөвхөн нэвтэрсэн ажилтан).
- **[2026-12-11] Тайлангийн үлдэгдэл (p6 review).** (2) `report.xlsx`
  бүх мөрийг санах ойд барьж нэг Buffer болгоно, rate limit байхгүй (D-14); EVENT-ийн хэмжээнд хангалттай, мянга
  мянгаар өсвөл `WorkbookWriter` стрим. (3) `exceljs` засвар удаан (доорх audit). (4) Захиалгын тоолол
  `events/seats.ts` ба `reports` (`readCurrent`, sold/held салгасан) хоёр газар: дүрэм өөрчлөгдвөл хоёуланг нь.
  (5) Excel «Тасалбар» нь зарагдсан өдрөөр, `/tickets` нэвтэрсэн өдрөөр шүүнэ (гэрээнд бичсэн); frontend-д хэлэх.
- **[2026-12-11] `pnpm audit` (2 high, 2 moderate, 1 low).** High: `unzipper` ≤0.12.3 (Zip Slip; `exceljs`-ээр, бид
  зөвхөн бичдэг тул унших зам хүрэхгүй) ба `effect` ≤3.22.0 (ReDoS; `prisma` CLI-ээр). Moderate: `uuid`, `glob`
  (`exceljs`, spectral-аар). Засвар нь `pnpm.overrides` (`unzipper@^0.12.4` г.м.) эсвэл `exceljs` солих: хамаарлын
  өөрчлөлт тул хэрэглэгчийн шийдвэр. Шийдсэний дараа CI-д `pnpm audit --audit-level high` алхам нэмнэ.

## Completed

- **2026-12-11 — Ledger cleanup** on `fix/ledger-cleanup`: L1 импортын чиглэл ESLint `no-restricted-imports`-оор
  (`eslint.config.mjs`, санаатай зөрчлөөр улайлгаж шалгав); текстэн талбарт NUL → 422; сүүлийн идэвхтэй админ
  (`409 last_admin`, админ мөрүүдийг түгжинэ); үхсэн session нэвтрэх үед устгагдана; 5, 6-р үеийн тестийн цоорхой.

- **2026-12-11 — `.clean/` дахин зохион байгуулалт** on `docs/per-event-buyer-limit`: decisions дугаартай (D-01…D-14),
  орлогдсон шийдвэр тусдаа; architecture кодтой тулгагдсан (хэрэгжсэн ✅ / төлөвлөсөн ⬜, `src/platform/` бүтэц);
  суурь бүтцээр гаргасан платформын шийдвэрүүд (RFC 9457, CORS, `x-permission`, docs UI/rate limit/outbox хойшлуулсан) бичигдэв.
