# Архитектур

Төлөвлөсөн хил. Код үүсэхэд энэ файлыг кодтой тулгаж, зөрсөн бол энд эсвэл кодонд засна.
Энэ repo нэг NestJS backend; frontend тусдаа repo.

## Repo

| Зам | Эзэмшил |
|---|---|
| `src/<module>/` | NestJS feature module: `controllers/`, `services/`, `dto/`; дүрэм ба `*.module.ts` module-ийн root-д |
| `src/platform/` | Prisma client, RFC 9457 алдаа ба Монгол каталог, request id, оролт parse. Бизнес модуль нэрлэхгүй |
| `prisma/` | Schema, forward-only migration |
| `openapi/openapi.yaml` | `/v1` гэрээ; эхэлж өөрчлөгдөнө |
| `test/` | e2e (бодит PostgreSQL), authorization matrix; unit spec эх файлынхаа хажууд |
| `docs/` | Roadmap, tasks |

## Модулиуд (импортын чиглэл дээрээс доош)

| Модуль | Хариуцлага | Хамаарал |
|---|---|---|
| `platform` | framework glue | — |
| `auth` | ажилтны нэвтрэлт, JWT, админ/шалгагч эрх, EVENT-ийн томилгоогоор scope | platform |
| `events` | EVENT тохиргоо, багтаамж, захиалгын цонх | platform, auth |
| `orders` | захиалагч таних, захиалга, нөөц, хүний лимит, захиалагчийн холбоос | platform, events |
| `payments` | Verify.MN QPay нэхэмжлэх, баталгаа тулгах, idempotency, зөрсөн төлбөрийн тулгалт | platform, orders |
| `tickets` | тасалбар олгох, QR, нэг тасалбарын холбоос, оролцогчийн нэр | platform, orders |
| `delivery` | и-мэйл ажлын төлөв, Verify.MN Email adapter, давталт | platform, tickets |
| `checkin` | QR шалгалт, нэг удаагийн нэвтрэлт, шалгагчийн scope | platform, auth, tickets |
| `reports` | тайлангийн нэг тооцоолол; графикийн өгөгдөл ба Excel хоёулаа энийг дуудна | platform, бусад модулийн унших query |

Доош чиглэсэн импорт л зөвшөөрөгдөнө. `payments` → `orders` → `events` нэг чиглэлтэй; `orders` нь `payments`-ийг нэрлэхгүй:
төлбөр баталгаажихад `payments` нь `orders`-ийн «борлуулалт болгох» үйлдлийг нэг transaction дотор дуудна.
Verify.MN HTTP дуудлага `payments`, `delivery`-ийн adapter файлд л байна; бусад газар provider-ийн нэр, хариу гарахгүй.

## Frontend-тэй гэрээ

- Холбоос нь зөвхөн `openapi/openapi.yaml`. Frontend backend-ийн код, schema-г импортлохгүй.
- Хариу дэлгэцэд шууд харуулах хэлбэртэй: тооцоолсон дүн, үлдэгдэл, нөөцийн дуусах цаг, QR шалгалтын үр дүнгийн код ба Монгол текст, ирцийн хувь («—» тохиолдол орно). Frontend дахин тооцохгүй.
- Алдаа RFC 9457 Problem, Монгол `detail`-тэй. Frontend алдааны кодоор салбарлана, текстийг parse хийхгүй.
- CORS-д зөвхөн тохиргоонд заасан frontend origin. Ажилтны session болон захиалагчийн холбоосын нууцыг URL-аас бусад газар log-д бичихгүй.
- QR-ийн агуулга нь тасалбарын таах боломжгүй token; зургийг frontend эсвэл и-мэйлийн template зурж болно, гэхдээ token-ийг backend л олгоно.
