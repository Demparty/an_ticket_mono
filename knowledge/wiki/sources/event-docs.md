---
title: EVENT-ийн төслийн баримтууд
aliases: [Төлөвлөгөө, Бизнесийн дүрэм]
type: source
created: 2026-12-11
updated: 2026-12-12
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
- Төлбөр: кодод Verify.MN QPay, шийдвэрээр Wire.MN руу шилжинэ. И-мэйл: SMTP2GO (D-32) [төлөвлөгөө](../../../docs/EVENT-PLAN.md#L16).
- Verify.MN тусдаа sandbox байхгүй гэж мэдээлсэн; Verify.MN интеграцыг зөвшөөрсөн туршилтын гүйлгээгээр батална [төлөвлөгөө](../../../docs/EVENT-PLAN.md#L64). Wire.MN/SMTP2GO бодит тест тусад нь.
- Худалдан авагч Google auth-оор нэвтэрч захиалга өгнө; admin/checker staff account тусдаа (D-45) [§1](../../../docs/EVENT-BUSINESS-LOGIC.md#L7).
- QR-ийг SMS-ээр хүргэхгүй [§4](../../../docs/EVENT-BUSINESS-LOGIC.md#L57).
- Захиалагчтай эцэслээгүй асуултууд [§8](../../../docs/EVENT-BUSINESS-LOGIC.md#L118) (одоогоор §8.6, §8.7). §8.9 D-46-аар шийдэгдсэн.

## Related

- [[overview]] · [[conventions]]
