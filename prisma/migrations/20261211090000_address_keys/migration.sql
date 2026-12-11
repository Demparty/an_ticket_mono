-- D-42: failed sign-ins also count per address. Rows live at most 30 minutes and carry no address, so the
-- existing ones are dropped rather than given a made-up key; at worst a running pause ends early.
DELETE FROM "login_failure";

-- AlterTable
ALTER TABLE "login_failure" ADD COLUMN     "ip_key" TEXT NOT NULL;

ALTER TABLE "login_failure"
  ADD CONSTRAINT "login_failure_ip_key_hex" CHECK ("ip_key" ~ '^[0-9a-f]{64}$');

-- CreateIndex
CREATE INDEX "login_failure_ip_key_failed_at_idx" ON "login_failure"("ip_key", "failed_at");
