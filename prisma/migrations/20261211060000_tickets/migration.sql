-- CreateTable
CREATE TABLE "ticket" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "order_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "attendee_name" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ticket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ticket_order_id_idx" ON "ticket"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_event_id_number_key" ON "ticket"("event_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "order_id_event_id_key" ON "order"("id", "event_id");

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_order_id_event_id_fkey" FOREIGN KEY ("order_id", "event_id") REFERENCES "order"("id", "event_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules the database keeps (D-16). Prisma does not introspect CHECK constraints.
ALTER TABLE "ticket"
  ADD CONSTRAINT "ticket_number_positive" CHECK ("number" >= 1),
  -- Unassigned is NULL, never blank (D-31); the API trims and allows 100 characters.
  ADD CONSTRAINT "ticket_attendee_name_present" CHECK (
    "attendee_name" IS NULL
    -- \s, not btrim: a tab or newline at either end is untrimmed too, as JavaScript's trim() sees it.
    OR ("attendee_name" !~ '^\s|\s$' AND length("attendee_name") BETWEEN 1 AND 100)
  );
