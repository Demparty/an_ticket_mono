# EVENT — Шинэ жилийн тасалбарын системийн хэрэгжүүлэх төлөвлөгөө

**Зорилго:** Худалдан авагч Google auth-оор нэвтэрч EVENT-ийн тохируулсан дээд тоо (анхдагч 20) хүртэл тасалбар авч, төлбөр батлагдмагц QR-уудаа дэлгэц болон и-мэйлээр авна. Үүдний ажилтан утасны веб камераар нэг удаа нэвтрүүлнэ. Админ борлуулалт, үлдэгдэл, ирцийг самбар болон Excel-ээр харна.

Энэ нь хэрэгжүүлэх төлөвлөгөө, ажиллаж буй системийн тайлан биш. Тооцоолол, эрх, төлөвийн шилжилт, онцгой тохиолдлын эх сурвалж: [Бизнесийн дүрэм](./EVENT-BUSINESS-LOGIC.md). Кодоос өмнө эцэслэх асуултууд: [Бизнесийн дүрэм §8](./EVENT-BUSINESS-LOGIC.md#8-нээлттэй-шийдвэр).

## Архитектур

Frontend ба backend тусдаа repo. **Энэ repo зөвхөн backend**: нэг NestJS API, нэг PostgreSQL. Frontend нь зөвхөн энэ API-ийн OpenAPI гэрээгээр холбогдоно. Тусдаа microservice, мобайл апп, QR төхөөрөмж шаардахгүй. Модулийн хил: [.clean/architecture.md](../.clean/architecture.md).

| Хэсэг | Хариуцлага |
|---|---|
| Frontend (тусдаа repo, энд хийхгүй) | Нийтийн EVENT, Google нэвтрэлт, захиалгын форм, төлбөр ба захиалгын төлөв, худалдан авагчийн тасалбарууд, дамжуулах тасалбарын хуудас, шалгагчийн камер, админы удирдлага ба график |
| Backend (энэ repo) — NestJS, Prisma | Staff нэвтрэлт (email/password) ба эрх; худалдан авагчийн Google auth; EVENT; захиалга ба суудлын нөөц; төлбөр (одоогийн кодод Verify.MN, D-44-ээр Wire.MN); тасалбар ба и-мэйл; ирц; тайлан |
| PostgreSQL | EVENT, ажилтан ба томилгоо, захиалагчийн түлхүүр, захиалга, төлбөрийн лавлагаа, тасалбар, нэвтрэлтийн цаг/шалгагч, и-мэйл илгээх ажлын төлөв |
| Гадаад үйлчилгээ | Google Sign-In (худалдан авагч). Төлбөр: одоогоор [Verify.MN](https://verify.mn/) QPay (кодод), шийдвэрээр Wire.MN руу шилжинэ (D-44). И-мэйл: SMTP2GO (тасалбарын холбоос, D-32). Нууц түлхүүр зөвхөн backend-д. |

Эрх, үнэ, лимит, төлбөрийн баталгаа, ирцийг frontend биш backend шийднэ. Frontend-д хэрэгтэй бүх тоо (үлдэгдэл, дуусах цаг, ирцийн хувь) API-аас бэлэн ирнэ. Суудал ба хүний лимитийг зэрэг хүсэлтээс хамгаалсан PostgreSQL transaction-аар шалгана. Төлбөр батлах, тасалбар олгох, и-мэйл илгээх ажлыг бүртгэх нь нэг transaction; гадаад и-мэйл дуудлагыг commit-ийн дараа хийнэ. График ба Excel нь нэг тайлангийн модулийн тооцооллыг ашиглана.

## Төслийн дүрэм ба мэдлэг

AN ERP backend (`../an_erp_backend`)-ийн зохион байгуулалтыг EVENT-д тааруулна; ERP-ийн домэйн дүрмийг хуулахгүй.

| Файл | Юу байна |
|---|---|
| [CLAUDE.md](../CLAUDE.md) (`AGENTS.md` нь түүний symlink) | AI агентын газрын зураг, ажлын мөчлөг, шалгах командууд |
| [.clean/decisions.md](../.clean/decisions.md) | Эцэслэсэн техникийн ба бизнесийн шийдвэр, шалтгаан |
| [.clean/architecture.md](../.clean/architecture.md) | Backend модулиуд, импортын чиглэл, frontend-тэй гэрээ |
| [docs/roadmap.md](./roadmap.md) | Үе шат бүрийн төлөв (✅ 🟡 ⬜) |
| [docs/tasks.json](./tasks.json) | Одоо хийж буй үеийн ажил бүрийн `id`, `title`, `done_when`, `passes` |
| `openapi/openapi.yaml` | API гэрээ: route, оролт, хариу, шаардлагатай эрх; кодоос өмнө бичнэ (1-р үед үүснэ). Frontend repo үүнийг л дагана. |
| `knowledge/` | Захиалагчаас ирсэн эх шаардлага (`raw/`), эх сурвалжтай бизнесийн дүрэм (`wiki/`), өдрийн changelog. Эхний гадны баримт ирэхэд үүснэ. |

Бодит захиалагчийн мэдээлэл, тасалбарын нууц холбоос, merchant түлхүүр repo-д хэзээ ч орохгүй.

## UML

### Урсгал

```mermaid
flowchart TD
  A[Худалдан авагч] -->|Google Sign-In| B[Backend: Google id_token verify]
  B -->|buyer session/JWT| C[EVENT сонгох]
  C --> D[Захиалга үүсгэх: овог, нэр, и-мэйл, утас, тоо]
  D --> E{Лимит/суудал/цонх OK?}
  E -- Үгүй --> X[409/422]
  E -- Тийм --> F[Order reserved + 15 мин hold]
  F --> G[Төлбөрийн нэхэмжлэх/checkout үүсгэх]
  G --> H[Провайдерийн төлбөр]
  H --> I[Webhook/callback + серверийн баталгаажуулалт]
  I --> J{Дүн/суудал/лимит OK?}
  J -- Үгүй --> K[mismatch/orphan/reconciliation]
  J -- Тийм --> L[Order paid + N ticket issue]
  L --> M[SMTP2GO имэйл: N тасалбарын линк]
  L --> N[Buyer/orders page: QR/нэр]
  N --> O[Зочны ticket link]
  O --> P[Gate check-in: admit/used/invalid]

  S[Admin/Checker] -->|email+password| T[Staff auth]
  T --> U[Admin: EVENT/report/reconciliation]
  T --> V[Checker: assigned event check-in]
```

### Класс (өгөгдлийн модель, `prisma/schema.prisma`)

```mermaid
classDiagram
  class Event {
    uuid id
    string name
    timestamptz startsAt
    string location
    int capacity
    timestamptz salesOpenAt
    timestamptz salesCloseAt
    int buyerLimit = 20
    int price = 100000
  }
  class Staff {
    uuid id
    string email
    string name
    StaffRole role
    string passwordHash
    timestamptz disabledAt?
  }
  class StaffSession {
    uuid id
    timestamptz absoluteExpiresAt
    timestamptz revokedAt?
  }
  class RefreshToken {
    string hash
    timestamptz expiresAt
    timestamptz usedAt?
  }
  class LoginFailure {
    string emailKey
    string ipKey
    timestamptz failedAt
  }
  class EventAssignment {
    timestamptz assignedAt
  }
  class EventBuyerLimitChange {
    int oldLimit
    int newLimit
    timestamptz changedAt
  }
  class Order {
    uuid id
    string lastName
    string firstName
    string email
    string phone
    int quantity
    int unitPrice
    int amount
    OrderStatus status
    timestamptz soldAt?
    timestamptz expiresAt
    timestamptz ticketEmailSentAt?
    string tokenHash
    string ipKey
  }
  class Payment {
    uuid id
    string invoiceId
    int amount
    PaymentStatus status
    string qrText
    string qrImage
    json urls
    timestamptz invoiceExpiresAt
    int paidAmount?
    timestamptz paidAt?
    timestamptz resolvedAt?
    string resolutionReason?
  }
  class OrphanPayment {
    uuid id
    string invoiceId
    int paidAmount
    timestamptz paidAt
  }
  class Ticket {
    uuid id
    int number
    string attendeeName?
    timestamptz usedAt?
    uuid scanId?
  }
  class StaffRole {
    <<enumeration>>
    admin
    checker
  }
  class OrderStatus {
    <<enumeration>>
    reserved
    paid
    expired
  }
  class PaymentStatus {
    <<enumeration>>
    pending
    paid
    mismatch
    issued_manually
    refund_marked
  }

  Staff "1" --> "*" StaffSession
  StaffSession "1" --> "*" RefreshToken
  Event "1" --> "*" EventAssignment
  Staff "1" --> "*" EventAssignment
  Event "1" --> "*" EventBuyerLimitChange
  Staff "1" --> "*" EventBuyerLimitChange : changedBy
  Event "1" --> "*" Order
  Order "1" --> "0..1" Payment
  Order "1" --> "*" OrphanPayment
  Order "1" --> "*" Ticket
  Event "1" --> "*" Ticket
  Staff "0..1" --> "*" Payment : resolvedBy
  Staff "0..1" --> "*" Ticket : usedBy
```

Token (захиалгын холбоос, тасалбарын QR) хүснэгтэнд байхгүй: hash эсвэл HMAC-аар гаргана (D-23, D-35).
Багтаамж, цонх, лимит, үнийн дүрэм migration-ийн CHECK constraint-д.

### Төлөв ([Бизнесийн дүрэм §7](./EVENT-BUSINESS-LOGIC.md#7-төлөвийн-шилжилт))

```mermaid
stateDiagram-v2
  state Order {
    [*] --> reserved : захиалга, 15 мин hold
    reserved --> paid : баталгаа таарч, нөөц хүчинтэй
    reserved --> expired : hold дууссан, төлөгдөөгүй / mismatch
    expired --> paid : хоцорсон төлбөр, суудал ба лимит хүрэлцсэн (D-26)
    paid --> [*]
  }
  state Payment {
    state "paid" as p_paid
    [*] --> pending : QPay нэхэмжлэх
    pending --> p_paid : баталгаа таарсан
    pending --> mismatch : дүн зөрсөн / захиалга expired
    mismatch --> issued_manually : админ гараар олгосон
    mismatch --> refund_marked : админ буцаалт тэмдэглэсэн
  }
  state Ticket {
    [*] --> issued : Order paid, N ширхэг
    issued --> used : эхний амжилттай QR шалгалт
    used --> used : давтан scan, анхны цагийг буцаана
  }
```

### Модулийн хамаарал (`eslint.config.mjs`-ийн `MODULE_DEPENDENCIES`)

```mermaid
flowchart BT
  platform
  auth --> platform
  events --> auth
  tickets --> events
  orders --> events
  orders --> tickets
  payments --> orders
  payments --> email
  email --> tickets
  reports --> events
  reports --> tickets
  health --> platform
  docs --> platform
```

Сум импортын чиглэл; `platform`-ыг бүгд импортлоно (сумыг давтаагүй). `orders` нь `payments`-ийг нэрлэхгүй:
`payments` нь `orders.markPaid`-ийг дуудна, тэр нь `tickets`-ээр нэг transaction-д тасалбар олгоно (D-33).

### Төлбөр баталгаажих дараалал

```mermaid
sequenceDiagram
  actor Buyer as Худалдан авагч
  participant API as orders / payments
  participant DB as PostgreSQL
  participant V as Verify.MN
  participant Mail as SMTP2GO

  Buyer->>API: POST захиалга
  API->>DB: lockEvent, суудал ба лимит шалгах, Order reserved
  API-->>Buyer: захиалгын холбоос, expiresAt
  Buyer->>API: нэхэмжлэх авах
  API->>V: invoice үүсгэх
  V-->>API: invoiceId, QR, bank urls
  API->>DB: Payment pending
  API-->>Buyer: QR, bank urls
  Buyer->>V: QPay-аар төлөх
  V->>API: callback (гарын үсэгтэй)
  API->>V: төлөв батлах (callback дангаараа баталгаа биш)
  V-->>API: paid, amount
  API->>DB: нэг transaction: Payment paid, Order paid, N Ticket
  Note over API,DB: дүн зөрсөн / суудал дууссан бол Payment mismatch (D-24)
  API->>Mail: тасалбарын холбоосууд (commit-ийн дараа)
  API->>DB: ticketEmailSentAt
```

## Хэрэгжүүлэх дараалал

| Үе | Хийх ажил | Хүлээн авах шалгуур |
|---|---|---|
| 1. Суурь, эрх, EVENT | Monorepo, schema, OpenAPI, ажилтны нэвтрэлт, томилгоо, EVENT тохиргоо | Админ огноо, цаг, байршил, багтаамж, захиалгын цонх, хүний дээд тоог тохируулна. Шалгагч өөр EVENT, төлбөр, тайланд хандахгүй. |
| 2. Захиалга | Худалдан авагчийн Google auth (D-45), заавал бөглөх дөрвөн талбар, хүний лимит, суудлын түр нөөц, дуусах цаг, худалдан авагчийн захиалгын хуудас | Google-ээр нэвтэрсэн худалдан авагч захиалга үүсгэнэ. Хүний дээд тоо 20 үед 12+8 зөвшөөрөгдөж, 12+9 татгалзана; 5 үед 5 зөвшөөрөгдөж, 6 татгалзана. Сүүлийн суудлыг зэрэг захиалахад багтаамж хэтрэхгүй. |
| 3. Төлбөр | Wire.MN төлбөрийн урсгал (D-44), серверээр төлөв батлах, хоцорсон төлбөр тулгах, админы тулгалтын үйлдэл | Буцах URL дангаараа баталгаа болохгүй. Давтан webhook/мэдэгдэл зэрэг ирсэн ч нэг удаа олгоно. Зөрсөн төлбөр тулгалтын жагсаалтад гарна. (Одоогийн код Verify.MN; migration task: `pay-wire-mn`.) |
| 4. QR ба Email | Дугаар, QR, тасалбар бүрийн холбоос; дэлгэц; нэр оноох; SMTP2GO-оор тасалбарын холбоос илгээх | 20 тасалбар дэлгэц дээр 20 QR-тай; нэг и-мэйлд 20 холбоостой. Зочны холбоосоор бусдын тасалбар харагдахгүй. |
| 5. Үүд | QR шалгах endpoint: зөвшөөрсөн / ашигласан (анхны цагтай) / хүчингүй / өөр EVENT гэсэн ялгаатай хариу, шалгагчийн scope | Хоёр зэрэг хүсэлт нэг QR-д нэг нэвтрэлт үүсгэнэ. Давтан хүсэлт анхны цагийг буцаана. Камер, өнгө, дуу, iPhone/Android туршилт frontend repo-д. |
| 6. Админ тайлан, Excel | EVENT ба хугацааны шүүлтүүртэй борлуулалт, захиалга, тасалбар, ирцийн тайлан API; .xlsx экспорт | Графикийн өгөгдөл, хураангуй, ижил шүүлтүүртэй Excel-ийн нийлбэр таарна. Шалгагч экспорт татах боломжгүй. |

Үе бүрийн хүлээн авах шалгуур нь backend-ийн хэсэг; дэлгэцийн шалгуурыг frontend repo хариуцна. Үе бүрийн ажлыг эхлэхэд `docs/tasks.json`-д задалж, дуусахад `docs/roadmap.md`-д ✅ болгоно.

## Админы шинжилгээний дэлгэц

Дэлгэцийг frontend зурна; backend асуулт бүрт шууд зурах боломжтой, шүүлтүүрийг буцаан тэмдэглэсэн хариу өгнө.

| Асуулт | Дүрслэл ба шүүлтүүр |
|---|---|
| Хэзээ хамгийн их борлуулав? | Баталгаажсан цаг/өдрөөр баганан график; тасалбарын тоо эсвэл төгрөгөөр харна. EVENT, огнооны интервал, Улаанбаатарын цаг хэрэглэнэ. |
| Хэдэн суудал одоо худалдах боломжтой вэ? | Борлуулсан, хүчинтэй түр нөөц, сул үлдэгдлийн зурвас. Түүхэн борлуулалтын интервалаас тусад нь «Одоогийн үлдэгдэл» гэж тэмдэглэнэ. |
| Нэг захиалгаар хэдийг авч байна вэ? | 1-ээс EVENT-ийн хүний дээд тоо хүртэл тасалбарын тоо тус бүрээр баталгаажсан захиалгын тоог харуулна. Хугацааны шүүлтүүр нь борлуулалтын графиктай адил. |
| Хэдэн хүн ирсэн бэ? | Ирсэн/ирээгүй тоо ба хувь бодит цагт шинэчлэгдэнэ. Доор нь тасалбар, оноосон нэр, нэвтэрсэн цагийн жагсаалт байна. |

## Баталгаажуулалт ба нээлтийн нөхцөл

- `pnpm verify`: typecheck, lint, API гэрээ (Spectral), unit болон тусгаарласан бодит PostgreSQL дээрх e2e; CI мөн `pnpm build`.
- Нэвт туршилт (backend-д e2e-ээр, frontend бэлэн болмогц дахин гараар), хүний дээд тоо 20: нэг хүн 12+8 тасалбар → 2 баталгаажсан захиалга, 2,000,000 ₮, 20 QR → нэг тасалбарыг хоёр утсаар зэрэг шалгах → самбар ба Excel дээр 1 ирсэн, 19 ирээгүй, ирц 5%. Тусдаа туршилтаар нэг дор 20 авахад нэг и-мэйлд 20 холбоос ирэхийг шалгана.
- Тестэд төлбөр/и-мэйлийн хариуг дуурайлган хугацаа дуусах, дүн зөрөх, давтан мэдэгдэл, gateway тасрах, илгээлт унах нөхцөлийг шалгана. Бодит Wire.MN төлбөр, SMTP2GO хүргэлт болон нээлтийн ажлын дарааллыг [Нээлтийн төлөвлөгөө](LAUNCH-PLAN.md)-өөр батална.
- [Бизнесийн дүрэм §8](./EVENT-BUSINESS-LOGIC.md#8-нээлттэй-шийдвэр)-ийн асуулт бүрийг тэнд заасан үеийн өмнө эцэслэнэ; эцэслээгүй бол тухайн үеийг эхлүүлэхгүй. D-45/D-46 (buyer Google auth, бүх Google account, 30 хоногийн session, OTP шаардахгүй) шийдэгдсэн.
