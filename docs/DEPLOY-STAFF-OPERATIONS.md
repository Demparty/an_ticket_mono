# Production: онлайн борлуулалтгүй эхний deploy

Энэ горимд staff нэвтрэлт, EVENT удирдах, нийтийн EVENT харах, өмнө нь олгосон QR тасалбар шалгах,
тайлан ба Excel ажиллана. Шинэ цахим тасалбар худалдахгүй. Frontend `salesOpen: false` үед худалдан авах
үйлдэл харуулахгүй; backend ч хүсэлтийг хүлээж авахгүй.

## Тохиргоо

- `NODE_ENV=production`, **`SALES_ENABLED=false`**. Анхдагч утга `true` тул deploy-д `false`-ийг ил тод тохируулна.
- Production PostgreSQL 17+, `DATABASE_URL`, Node.js 24+, `package.json`-д заасан pnpm. Demo сан болон `_test`
  санг production-д ашиглахгүй; production сан дээр e2e тест хэзээ ч ажиллуулахгүй.
- `JWT_PRIVATE_KEY`, `TICKET_TOKEN_SECRET`, HTTPS `PUBLIC_WEB_URL`, `CORS_ORIGINS`, proxy-ийн яг тоотой
  `TRUST_PROXY`. Түлхүүр, URL-аа instance хооронд ижил байлгана; QR түлхүүрийг deploy бүрт солихгүй.
- `GOOGLE_CLIENT_IDS`, Verify.MN болон SMTP2GO тохиргоо энэ горимд шаардахгүй, тохируулсан байсан ч ашиглахгүй.
  Төлбөрийн webhook болон нөөцийн expiry job мөн зогсоно. **Идэвхтэй төлбөртэй орчныг энэ горим руу солихын
  өмнө pending нэхэмжлэхийг эцэслэж, мөнгийг тулгана.** Энэ горимыг төлбөрийн доголдлын үеийн шууд унтраалга
  болгож хэрэглэхгүй.
- `API_DOCS`-ийг тохируулахгүй, `LOG_FORMAT=json` ашиглана. Reverse proxy HTTPS, хязгаарлалт, зохих `TRUST_PROXY`
  тохиргоотой байна. Захиалга, тасалбарын token, хүсэлтийн body-г access log-д хадгалахгүй.

## Deploy ба шалгалт

1. CI/staging-д `pnpm verify`, `pnpm build`. Production өгөгдлийн санг нөөцөлж, сэргээх замыг батална.
2. Production env-тэй release дээр `pnpm install --frozen-lockfile`, `pnpm prisma:generate`, `pnpm build`,
   `pnpm prisma:deploy`. Шинэ санд эхний админ шаардлагатай бол тусад нь `pnpm seed`; bootstrap нууц үгийг
   deploy процессын байнгын тохиргоонд үлдээхгүй. Демо account, өгөгдөл оруулахгүй.
3. `pnpm start:prod`-ыг процесс удирдагчаар асаана. `/v1/health` нь `200`, `/api/docs` нь хаалттайг шалгана.
4. Админ ба шалгагчийн нэвтрэлт, зөвхөн томилогдсон EVENT, тайлан/Excel, зөвшөөрөгдсөн туршилтын QR-ийн
   нэг удаагийн нэвтрэлтийг батална. Өмнө тасалбаргүй цэвэр санд QR туршилтыг seeded staging дээр хийнэ.
5. Нийтийн EVENT-ийн `salesOpen: false`, buyer login `503 sales_paused` болохыг шалгана. Хариу буруу бол
   борлуулалтыг асаахгүй; deploy тохиргоог засах эсвэл migration-тэй нийцтэй өмнөх release рүү буцна.

Цахим борлуулалт нээх тусдаа шалгуур [Нээлтийн төлөвлөгөө](LAUNCH-PLAN.md)-д бий.
