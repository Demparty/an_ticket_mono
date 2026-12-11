-- AlterTable
ALTER TABLE "order" ADD COLUMN     "sold_at" TIMESTAMPTZ(6);


-- Rules the database keeps (D-39): a paid order always has its sale time, nothing else has one.
ALTER TABLE "order"
  ADD CONSTRAINT "order_sold_at_when_paid" CHECK (("status" = 'paid') = ("sold_at" IS NOT NULL));
