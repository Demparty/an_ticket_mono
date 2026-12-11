-- AlterTable
ALTER TABLE "order" ADD COLUMN     "sold_at" TIMESTAMPTZ(6);


-- No paid order exists before this phase ships (D-39); should one, its sale time is the payment's, else its last change.
UPDATE "order" o SET "sold_at" = COALESCE(
  (SELECT p."paid_at" FROM "payment" p WHERE p."order_id" = o."id" AND p."paid_at" IS NOT NULL),
  o."updated_at")
WHERE o."status" = 'paid';

-- Rules the database keeps (D-39): a paid order always has its sale time, nothing else has one.
ALTER TABLE "order"
  ADD CONSTRAINT "order_sold_at_when_paid" CHECK (("status" = 'paid') = ("sold_at" IS NOT NULL));
