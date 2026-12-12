-- CreateIndex
CREATE INDEX "login_failure_failed_at_idx" ON "login_failure"("failed_at");

-- CreateIndex
CREATE INDEX "order_status_expires_at_idx" ON "order"("status", "expires_at");
