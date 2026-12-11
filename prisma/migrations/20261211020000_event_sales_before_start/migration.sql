-- D-18: the sales window closes no later than the EVENT starts.
-- Prisma does not introspect CHECK constraints, so schema.prisma stays unchanged.
-- NOT VALID then VALIDATE: the row scan holds a lock that lets reads and writes go on. A row that already breaks
-- the rule stops the deploy; find it first with: SELECT id FROM event WHERE sales_close_at > starts_at;
ALTER TABLE "event"
  ADD CONSTRAINT "event_sales_before_start" CHECK ("sales_close_at" <= "starts_at") NOT VALID;
ALTER TABLE "event" VALIDATE CONSTRAINT "event_sales_before_start";
