-- AlterTable
ALTER TABLE "ticket" ADD COLUMN     "scan_id" UUID,
ADD COLUMN     "used_at" TIMESTAMPTZ(6),
ADD COLUMN     "used_by" UUID;

-- CreateIndex
CREATE INDEX "ticket_used_by_idx" ON "ticket"("used_by");

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_used_by_fkey" FOREIGN KEY ("used_by") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules the database keeps (D-36): one entry, recorded whole or not at all.
ALTER TABLE "ticket"
  ADD CONSTRAINT "ticket_use_fields" CHECK (
    ("used_at" IS NULL AND "used_by" IS NULL AND "scan_id" IS NULL)
    OR ("used_at" IS NOT NULL AND "used_by" IS NOT NULL AND "scan_id" IS NOT NULL)
  );
