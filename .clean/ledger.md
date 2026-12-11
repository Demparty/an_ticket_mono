# Cleanup Ledger

Зөвхөн cleanup ажил энд байна. Бүтээгдэхүүний ажил [roadmap](../docs/roadmap.md)-д, урт хугацааны
шийдвэр [decisions](decisions.md)-д бичигдэнэ. Хаагдсан ажлыг товч мөр болгон үлдээнэ; дэлгэрэнгүй нь
дурдсан commit болон `git log -p -- .clean/ledger.md`-д байна.

## Active work

- **L1 — Модулийн импортын чиглэлийг lint-ээр шалгах.** [architecture.md](architecture.md)-ийн «доош чиглэсэн
  импорт» одоо текст л. Хоёр дахь бизнес модуль (`events`) нэмэгдэхэд ESLint `no-restricted-imports`
  (эсвэл ERP-ийн хэрэглэсэн аргаар) дүрэм нэмж, санаатай зөрчлөөр нэг удаа улайлгаж шалгана.
  Одоо нэмбэл шалгах модуль байхгүй.

## Completed

- **2026-12-11 — `.clean/` дахин зохион байгуулалт** on `docs/per-event-buyer-limit`: decisions дугаартай (D-01…D-14),
  орлогдсон шийдвэр тусдаа; architecture кодтой тулгагдсан (хэрэгжсэн ✅ / төлөвлөсөн ⬜, `src/platform/` бүтэц);
  суурь бүтцээр гаргасан платформын шийдвэрүүд (RFC 9457, CORS, `x-permission`, docs UI/rate limit/outbox хойшлуулсан) бичигдэв.
