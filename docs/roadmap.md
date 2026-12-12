# Roadmap

Үе шат ба хүлээн авах шалгуурын эх сурвалж [EVENT-PLAN.md «Хэрэгжүүлэх дараалал»](EVENT-PLAN.md#хэрэгжүүлэх-дараалал).
Энэ repo зөвхөн backend; дэлгэцийн ажил frontend repo-ийн roadmap-д. Энэ файл зөвхөн төлөв хөтөлнө; шалгуурыг давхар бичихгүй. Одоо хийж буй үеийн алхмууд [tasks.json](tasks.json)-д.

Тэмдэглэгээ: ✅ хийгдсэн · 🟡 хэсэгчлэн · ⬜ хийгдээгүй.

| Үе | Төлөв | Тайлбар |
|---|---|---|
| 0. Төлөвлөлт | 🟡 | Баримт бэлэн. [Нээлттэй шийдвэр §8](EVENT-BUSINESS-LOGIC.md#8-нээлттэй-шийдвэр) захиалагчтай эцэслэгдээгүй |
| 1. Суурь, эрх, EVENT | ✅ | Суурь бүтэц ✅ (CI-д e2e ногоон), Swagger docs `/api/docs` ✅, schema ✅, OpenAPI ✅, нэвтрэлт ✅, EVENT ✅ |
| 2. Захиалга | ✅ | p2-schema, p2-order, p2-status, p2-expiry; гэрээ frontend-д мэдэгдсэн (2026-12-11) |
| 3. QPay төлбөр | ✅ | p3-*; гэрээ frontend-д мэдэгдсэн (2026-12-11). D-24…D-30. Verify.MN API: [verify-mn-api](../knowledge/wiki/sources/verify-mn-api.md) |
| 4. QR ба Email | 🟡 | QR, холбоос, нэр ✅, гэрээ frontend-д мэдэгдсэн; D-31…D-35. И-мэйл (`p4-email`) Verify.MN-ийн хариуг хүлээнэ (D-32), тиймээс «нэг и-мэйлд 20 холбоос» шалгуур хүртэл үе бүрэн дуусахгүй |
| 5. Үүд | ✅ | Үүдний QR шалгалт (D-36, D-37); гэрээ frontend-д мэдэгдсэн |
| 6. Админ тайлан, Excel | ✅ | Тайлан, жагсаалт, Excel (D-38…D-41); гэрээ frontend-д мэдэгдсэн |
| Нээлт | ⬜ | [tasks.json](tasks.json): `pay-orphan`, `ledger-low` (код); `frontend-notify`, `deploy-prep`, `launch-verify-mn`, `decide-8-6-8-7`, `retention-job` (хэрэглэгч, захиалагч) |
