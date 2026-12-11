---
title: Verify.MN API (QPay, Email)
aliases: [Verify.MN, QPay нэхэмжлэх, Verify.MN Email]
type: source
created: 2026-12-11
updated: 2026-12-11
tags: [payment, email, verify-mn]
sources: [https://verify.mn/llms.txt, https://verify.mn/openapi.json, https://verify.mn/docs/qpay-invoice.md, https://verify.mn/docs/qpay-status.md, https://verify.mn/docs/qpay-terms.md, https://verify.mn/docs/callback.md, https://verify.mn/docs/errors.md, https://verify.mn/docs/start.md, https://verify.mn/docs/faq.md, https://verify.mn/docs/email-send.md, https://verify.mn/docs/email-status.md, https://verify.mn/docs/templates.md, https://verify.mn/security/]
---

# Verify.MN API: QPay ба Email (эх сурвалж)

Verify.MN-ийн өөрийн хөгжүүлэгчийн баримтаас 2026-12-11-нд уншсан (OpenAPI `info.version` 1.41.0) [openapi](https://verify.mn/openapi.json).
Бүх баримт Verify.MN-ийн сайтаас; QPay-ийн шууд API-аас (developer.qpay.mn) юу ч аваагүй, учир нь Verify.MN өөрийн замтай.
Нууц түлхүүр, merchant мэдээлэл энд байхгүй.

## 1. Нэвтрэлт ба орчин

- API base URL нь `https://api.verify.mn` [llms.txt](https://verify.mn/llms.txt).
- Нэвтрэлт нь төслийн API түлхүүр: `Authorization: Bearer vrf_...`; OAuth token авах алхам байхгүй [llms.txt](https://verify.mn/llms.txt), [openapi securitySchemes](https://verify.mn/openapi.json).
- Түлхүүр үүсгэх үед нэг л удаа бүтнээр харагдана; шинээр авбал хуучин нь тэр даруй хүчингүй болж 401 буцаана [start](https://verify.mn/docs/start.md).
- Түлхүүрийн хугацааны тухай баримтад бичигдээгүй; шинээр авах хүртэл хүчинтэй гэж ойлгогдоно (UNCONFIRMED) [start](https://verify.mn/docs/start.md).
- Төслийг IP хаягаар хязгаарлаж болно; бусад хаягаас 403 `IP_NOT_ALLOWED` [start](https://verify.mn/docs/start.md).
- Шинэ төсөлд бүх үйлчилгээ унтраалттай; унтраалттай үйлчилгээ 403 буцаана [start](https://verify.mn/docs/start.md).
- Тусдаа туршилтын (sandbox) орчин байхгүй; бүртгэлийн 5 000 ₮ бонусоор бодит үйлчилгээг туршина, бодит хэрэглээнд шилжихэд код, түлхүүр өөрчлөгдөхгүй [start](https://verify.mn/docs/start.md).
- Бүртгэл нь утаснаас 144773 руу SMS илгээж нэвтрэх замаар үүснэ [start](https://verify.mn/docs/start.md).

## 2. Нэхэмжлэх үүсгэх: `POST /qpay/invoices`

- `Idempotency-Key` header заавал, 1–128 тэмдэгт [qpay-invoice](https://verify.mn/docs/qpay-invoice.md), [openapi](https://verify.mn/openapi.json).
- Body: `amount` (заавал, төгрөгөөр, бүхэл, 100–100 000 000), `description` (заавал, 1–100 тэмдэгт, төлбөрийн хуулгад харагдана), `callbackUrl` (сонголттой, `https://`) [qpay-invoice](https://verify.mn/docs/qpay-invoice.md).
- Body-д өөр талбар зөвшөөрөхгүй (`additionalProperties: false`): валют, хугацаа, бидний захиалгын дугаарын тусдаа талбар байхгүй [openapi](https://verify.mn/openapi.json).
- Захиалгын дугаараа `callbackUrl`-ийн query-д өөрсдөө оруулна (`?order=1042`) [qpay-invoice](https://verify.mn/docs/qpay-invoice.md).
- Хариу 201: `invoiceId`, `status` (`OPEN`), `amount`, `description`, `qrText`, `qrImage` (base64 PNG), `urls` (`name`, `logo`, `link` бүхий банкны аппын холбоос), `expiresAt` [qpay-invoice](https://verify.mn/docs/qpay-invoice.md).
- Short URL талбар хариунд байхгүй [qpay-invoice](https://verify.mn/docs/qpay-invoice.md).
- Төлөгчийн банкны аппад хүлээн авагч «БАТУ МАЙНД» гэж харагдана; гүйлгээний утгад бизнесийн нэр, захиалгын дугаараа бичнэ [qpay-terms](https://verify.mn/docs/qpay-terms.md).
- Алдаа: 400 `VALIDATION_FAILED`, 401 `UNAUTHORIZED`, 402 `INSUFFICIENT_BALANCE`, 403 `SCOPE_NOT_ALLOWED` / `IP_NOT_ALLOWED`, 409 `SETTINGS_INCOMPLETE` / `IDEMPOTENCY_IN_PROGRESS`, 422 `IDEMPOTENCY_CONFLICT`, 424 `THIRD_PARTY` [qpay-invoice](https://verify.mn/docs/qpay-invoice.md).
- 1 % төлөвлөгөөнд сүүлийн 1 цагт үүсгэсэн нээлттэй нэхэмжлэх бүрд 50 ₮ үлдэгдэл байх ёстой, эс бөгөөс 402 [qpay-invoice](https://verify.mn/docs/qpay-invoice.md).

## 3. Төлөгдсөний дохио (callback)

- `callbackUrl` өгсөн бол нэхэмжлэх төлөгдөхөд GET хүсэлт очно; орхивол дохио очихгүй [qpay-invoice](https://verify.mn/docs/qpay-invoice.md).
- Хаягийн бидний параметр хэвээр үлдэж, `invoiceId`, `status` (үргэлж `PAID`), `amount` (төлөгдсөн дүн), `paidAt` нэмэгдэнэ [qpay-status](https://verify.mn/docs/qpay-status.md).
- Дохио бүр `x-verify-signature: t=…,s=…` толгойтой; `s` = HMAC-SHA256(callback-ийн нууц, `"<t>.<зам>?<query>"`), 64 тэмдэгт жижиг hex [callback](https://verify.mn/docs/callback.md).
- Зам, query-г percent-encoding тайлахгүй хүлээн авсан хэлбэрээр нь авна; `t` 5 минутаас илүү зөрвөл 401 буцаана [callback](https://verify.mn/docs/callback.md).
- Гарын үсэг шалгасны дараа ч захиалгад хадгалсан `invoiceId`-аар `GET /qpay/invoices/{invoiceId}` дуудаж дахин батална [qpay-status](https://verify.mn/docs/qpay-status.md), [security](https://verify.mn/security/).
- Callback-аас үл хамааран шийдвэрийг төлөв асууж гаргана [faq](https://verify.mn/docs/faq.md).
- Бид 3 секундын дотор 2xx хариулна; эс бөгөөс 1, 5, 30 минут, 2 цагийн дараа дахин илгээнэ, нийт 5 оролдлого [qpay-status](https://verify.mn/docs/qpay-status.md).
- Дахин оролдлого бүрд `t` шинэ; redirect хийвэл гарын үсгийн толгой дамжихгүй [callback](https://verify.mn/docs/callback.md).
- Дохио 2 тогтмол IP-аас ирэх ба тэдгээр нь console-ийн Холболт хэсэгт байна; IP шүүлт гарын үсгийг орлохгүй [callback](https://verify.mn/docs/callback.md).
- Нууц солиход шилжилтийн үед хуучин ба шинэ нууцын аль нэгийг хүлээн авдаг байх ёстой [callback](https://verify.mn/docs/callback.md).
- Callback хаяг `https://` байх ёстой [security](https://verify.mn/security/).

## 4. Төлбөр шалгах: `GET /qpay/invoices/{invoiceId}`

- Хариу 200: `invoiceId`, `status`, `amount`, `description`, `paidAt` (төлөгдөөгүй бол `null`), `expiresAt` [qpay-status](https://verify.mn/docs/qpay-status.md).
- `status` = `OPEN` (хүлээгдэж байна) | `PAID` | `EXPIRED` (24 цагийн дотор төлөгдөөгүй) [qpay-status](https://verify.mn/docs/qpay-status.md).
- Алдаа: 401 `UNAUTHORIZED`, 404 `NOT_FOUND` [qpay-status](https://verify.mn/docs/qpay-status.md).
- Хэрэглэгч төлж байх үед 3 секунд тутам асууна; 3 секундээс богино зайтай асууж болохгүй [qpay-status](https://verify.mn/docs/qpay-status.md), [faq](https://verify.mn/docs/faq.md).
- Төлөв `PAID` ба дүн захиалгын дүнтэй тэнцүү бол л төлөгдсөнд тооцно; нэг нэхэмжлэхийг нэг захиалгад нэг удаа тооцно [qpay-status](https://verify.mn/docs/qpay-status.md).
- Нэхэмжлэхийн жагсаалт, хуудаслалт, QPay-ийн `payment_id` маягийн гүйлгээний дугаар API-д байхгүй [openapi paths](https://verify.mn/openapi.json).
- Хариуны `amount` нь нэхэмжлэхийн дүн үү, төлөгдсөн дүн үү гэдэг бичигдээгүй (UNCONFIRMED) [qpay-status](https://verify.mn/docs/qpay-status.md).

## 5. Хугацаа ба цуцлалт

- Нэхэмжлэх үүссэнээс хойш 24 цаг хүчинтэй; хугацааг хүсэлтээр тохируулах талбар байхгүй [qpay-invoice](https://verify.mn/docs/qpay-invoice.md), [openapi](https://verify.mn/openapi.json).
- Хугацаа дууссан нэхэмжлэхийг шинээр үүсгэнэ [qpay-terms](https://verify.mn/docs/qpay-terms.md).
- Нэхэмжлэх цуцлах зам API-д байхгүй; QPay-ийн хоёр зам л бий (`POST /qpay/invoices`, `GET /qpay/invoices/{invoiceId}`) [openapi paths](https://verify.mn/openapi.json).
- Төлөгдөөгүй, хугацаа дууссан нэхэмжлэхэд 50 ₮ хасагдахгүй [qpay-terms](https://verify.mn/docs/qpay-terms.md).
- Хугацаа дууссаны дараа төлөх боломжтой эсэх, төлбөрийг буцаах (refund) API байгаа эсэх бичигдээгүй (UNCONFIRMED).

> ⚠️ Зөрчил: манай захиалгын нөөц 24 цагаас богино бол нөөц дууссаны дараа ч нэхэмжлэх `OPEN` хэвээр, төлөгдөж болно; цуцлах зам байхгүй [qpay-invoice](https://verify.mn/docs/qpay-invoice.md), [openapi paths](https://verify.mn/openapi.json). Энэ нь [§7 `reserved` → `expired`](../../../docs/EVENT-BUSINESS-LOGIC.md#L78) ба [§3 зөрсөн төлбөр (D-24)](../../../docs/EVENT-BUSINESS-LOGIC.md#L33)-д хамаарна; хэрэглэгчээс асууна.

## 6. Idempotency

- Ижил `Idempotency-Key`-ээр дахин илгээвэл давхар нэхэмжлэх үүсэхгүй, өмнөх хариу буцна [qpay-invoice](https://verify.mn/docs/qpay-invoice.md).
- Ижил түлхүүрээр өөр body илгээвэл 422 `IDEMPOTENCY_CONFLICT`; дахин илгээхдээ body-г талбарын дараалал хүртэл ижил байлгана [errors](https://verify.mn/docs/errors.md).
- 5xx, хариугүй, 409 `IDEMPOTENCY_IN_PROGRESS`, 424, 429 үед ижил түлхүүрээр дахин илгээнэ; бусад 4xx үед хүсэлтээ засна [errors](https://verify.mn/docs/errors.md).
- eBarimt-д түлхүүрийн хариуг 24 цаг хадгална гэж бичсэн; QPay-д хадгалах хугацаа бичигдээгүй (UNCONFIRMED) [llms-full](https://verify.mn/llms-full.txt).
- Захиалгын дугаараар (reference) давхардлыг шалгах механизм байхгүй; зөвхөн `Idempotency-Key` [openapi](https://verify.mn/openapi.json).
- Давхар callback ирж болно (5 оролдлого); давхар тооцохоос «нэг нэхэмжлэх — нэг захиалга, нэг удаа» дүрмээр хамгаална [qpay-status](https://verify.mn/docs/qpay-status.md).

## 7. Хязгаар, алдааны хэлбэр

- Алдааны хэлбэр: `{"statusCode":403,"message":"…","code":"SCOPE_NOT_ALLOWED"}`; `message` Монголоор, салаалалтыг `code`-оор хийнэ [errors](https://verify.mn/docs/errors.md).
- Бусад код: 403 `RESTRICTED` / `SERVICE_DISABLED`, 423 `ACCOUNT_FROZEN`, 429 `RATE_LIMITED`, 500 `INTERNAL_ERROR`, 503 `UNAVAILABLE` / `QUEUE_UNAVAILABLE` [errors](https://verify.mn/docs/errors.md).
- Нэг IP-аас минутад 1 500 хүсэлт; үүсгэх хүсэлт (QPay нэхэмжлэх, Email г.м.) минутад 600; хэтэрвэл тэр IP-д 10 минут 429 [errors](https://verify.mn/docs/errors.md).
- Өгөгдөл өөрчлөх хүсэлт нэг түлхүүрээр минутад 600 хүртэл [errors](https://verify.mn/docs/errors.md).
- 429-ийн `code` өөр өөр ирж болох тул HTTP төлөвөөр таньж, хүлээх хугацааг аажмаар уртасгана [errors](https://verify.mn/docs/errors.md).
- Үнэ: 1 % төлөвлөгөөнд төлөгдсөн нэхэмжлэх бүрд 50 ₮ үлдэгдлээс хасагдана; 2 % төлөвлөгөөнд 0.6 % үлдэгдэлд орно; хоёуланд QPay-ийн 1 % багтсан [qpay-terms](https://verify.mn/docs/qpay-terms.md).
- QPay-г асаахын өмнө төлбөр хүлээн авах данс тохируулна, эс бөгөөс 409 `SETTINGS_INCOMPLETE` [qpay-terms](https://verify.mn/docs/qpay-terms.md), [qpay-invoice](https://verify.mn/docs/qpay-invoice.md).

## 8. Email (4-р үе)

- `POST /email`, `Idempotency-Key` заавал; body: `to` (имэйл, ≤254), `type` (загварын төрөл), `data` (сонголттой) [email-send](https://verify.mn/docs/email-send.md), [openapi](https://verify.mn/openapi.json).
- Хариу 202: `requestId`, `status`, `price`, `charged`, `createdAt`; имэйл бүр 10 ₮ [email-send](https://verify.mn/docs/email-send.md).
- `GET /email/{requestId}`: `QUEUED` | `SENT` (имэйл серверт хүлээн авагдсан) | `FAILED` (`reason: EXPIRED` байж болно, төлбөр буцна) [email-status](https://verify.mn/docs/email-status.md).
- Хүчинтэй хугацаа: `otp.*` нь `data.minutes`, `receipt.*` нь 24 цаг, бусад нь 1 цаг; лог 30 хоног [email-status](https://verify.mn/docs/email-status.md).
- Имэйл зөвхөн бэлэн загвараар явна, чөлөөт текст илгээх боломжгүй; сурталчилгааны имэйл хориотой [email-send](https://verify.mn/docs/email-send.md), [faq](https://verify.mn/docs/faq.md).
- Загварууд: `order.*`, `payment.*`, `booking.*`, `account.*`, `receipt.payment`, `receipt.ebarimt` г.м.; `orderId` нь латин үсэг, тоо, зураас, 16 хүртэл тэмдэгт; `items[].name` 40 тэмдэгт хүртэл, холбоосгүй [templates](https://verify.mn/docs/templates.md).
- Тасалбарын холбоос дамжуулах загвар, талбар жагсаалтад байхгүй; шинэ загвар хэрэгтэй бол info@verify.mn-д мэдэгдэнэ [templates](https://verify.mn/docs/templates.md).
- Брэнд батлагдах хүртэл зөвхөн өөрийн бүртгэлтэй хаяг руу илгээнэ (403 `BRAND_PENDING`); батлагдсанаас хойш 7 хоногт Email өдөрт 500 хүртэл [email-send](https://verify.mn/docs/email-send.md), [errors](https://verify.mn/docs/errors.md).

> ⚠️ Зөрчил: бизнесийн дүрэм нэг и-мэйлд N тасалбарын холбоос илгээхийг шаардана [§4](../../../docs/EVENT-BUSINESS-LOGIC.md#L39), харин Verify.MN Email зөвхөн загвартай, холбоос дамжуулах талбаргүй [templates](https://verify.mn/docs/templates.md). Хэрэглэгч ба Verify.MN-ээс асууна.

## UNCONFIRMED: Verify.MN-ээс асуух

1. Нэхэмжлэхийг цуцлах, хугацааг 24 цагаас богиносгох боломж бий юу; хугацаа дууссаны дараа QPay төлбөр хүлээн авах уу?
2. Төлбөр буцаах (refund) API бий юу, эсвэл зөвхөн гараар уу?
3. Хэсэгчлэн эсвэл илүү төлөлт боломжтой юу; `GET` хариуны `amount` нь нэхэмжлэхийн эсвэл төлөгдсөн дүн үү?
4. QPay-ийн `Idempotency-Key`-ийн хариуг хэр удаан хадгалах вэ?
5. API түлхүүрийн хугацаа, нэг төсөлд хэд хэдэн түлхүүр байх боломж.
6. Тасалбарын холбоосыг Email-ээр илгээх загвар (N холбоос) нэмэх боломж.
7. QPay-ийн гүйлгээний дугаар (тайлан, буцаалтад) API-аар авах боломж.

## Related

- [[overview]] · [[conventions]] · [EVENT-ийн төслийн баримтууд](event-docs.md)
