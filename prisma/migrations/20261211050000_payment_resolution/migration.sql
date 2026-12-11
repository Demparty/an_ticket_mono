-- AlterEnum
ALTER TYPE "payment_status" ADD VALUE 'issued_manually';
ALTER TYPE "payment_status" ADD VALUE 'refund_marked';

-- AlterTable
ALTER TABLE "payment" ADD COLUMN     "resolution_reason" TEXT,
ADD COLUMN     "resolved_at" TIMESTAMPTZ(6),
ADD COLUMN     "resolved_by" UUID;

-- CreateIndex
CREATE INDEX "payment_status_paid_at_idx" ON "payment"("status", "paid_at");

-- CreateIndex
CREATE INDEX "payment_resolved_by_idx" ON "payment"("resolved_by");

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules the database keeps (D-16). The new enum values cannot be used in this transaction, so status is compared as text.
ALTER TABLE "payment"
  -- A resolution is all three facts or none, and only on a resolved payment (D-24).
  ADD CONSTRAINT "payment_resolution_fields" CHECK (
    ("status"::text IN ('issued_manually', 'refund_marked')
      AND "resolved_by" IS NOT NULL AND "resolved_at" IS NOT NULL
      -- IS NOT NULL first: a NULL length would make the CHECK unknown, which passes.
      AND "resolution_reason" IS NOT NULL AND length(btrim("resolution_reason")) BETWEEN 1 AND 500)
    OR ("status"::text NOT IN ('issued_manually', 'refund_marked')
      AND "resolved_by" IS NULL AND "resolved_at" IS NULL AND "resolution_reason" IS NULL)
  );
