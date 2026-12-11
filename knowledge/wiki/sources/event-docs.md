---
title: EVENT-ийн төслийн баримтууд
aliases: [Төлөвлөгөө, Бизнесийн дүрэм]
type: source
created: 2026-12-11
updated: 2026-12-11
tags: [project, requirements]
sources: [docs/EVENT-PLAN.md, docs/EVENT-BUSINESS-LOGIC.md]
---

# EVENT-ийн төслийн баримтууд (эх сурвалж)

`docs/` дахь хоёр баримт нь шаардлагын үнэний эх сурвалж. Эдгээрийг хуулахгүй, шууд эшилнэ.

| Файл | Домэйн агуулга |
|---|---|
| [EVENT-PLAN.md](../../../docs/EVENT-PLAN.md) | Зорилго, гадаад үйлчилгээ, үе шат, нээлтийн нөхцөл |
| [EVENT-BUSINESS-LOGIC.md](../../../docs/EVENT-BUSINESS-LOGIC.md) | Эрх, захиалга, төлбөр, тасалбар, үүд, тайлан, төлөвийн шилжилт, нээлттэй шийдвэр |

- Нэг тасалбар 100,000 ₮, захиалгын дүн = тоо × 100,000 ₮ [§2.3](../../../docs/EVENT-BUSINESS-LOGIC.md#L17).
- Нэг хүний авах дээд тоог EVENT бүрт админ тохируулна, анхдагч 20 [§2.4](../../../docs/EVENT-BUSINESS-LOGIC.md#L18).
- Төлбөр ба и-мэйлийг Verify.MN-ээр; Wire.mn ашиглахгүй [төлөвлөгөө](../../../docs/EVENT-PLAN.md#L16).
- Verify.MN тусдаа sandbox байхгүй гэж мэдээлсэн; бодит интеграцыг зөвшөөрсөн туршилтын гүйлгээгээр батална [төлөвлөгөө](../../../docs/EVENT-PLAN.md#L64).
- QR-ийг SMS-ээр хүргэхгүй [§4](../../../docs/EVENT-BUSINESS-LOGIC.md#L39).
- Захиалагчтай эцэслээгүй асуултууд [§8](../../../docs/EVENT-BUSINESS-LOGIC.md#L92).

## Related

- [[overview]] · [[conventions]]
