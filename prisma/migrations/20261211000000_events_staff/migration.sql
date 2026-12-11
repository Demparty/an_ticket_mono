-- PostgreSQL 18 ships uuidv7(); on 17 this defines the same RFC 9562 layout (48-bit ms timestamp,
-- version 7, random rest). Skipped where the built-in exists, so upgrading needs no migration.
DO $$
BEGIN
  IF to_regprocedure('uuidv7()') IS NULL THEN
    CREATE FUNCTION uuidv7() RETURNS uuid LANGUAGE sql VOLATILE AS $f$
      SELECT encode(
        set_bit(set_bit(
          overlay(uuid_send(gen_random_uuid())
                  PLACING substring(int8send((extract(epoch FROM clock_timestamp()) * 1000)::bigint) FROM 3)
                  FROM 1 FOR 6),
          52, 1), 53, 1),
        'hex')::uuid
    $f$;
  END IF;
END $$;
-- CreateEnum
CREATE TYPE "staff_role" AS ENUM ('admin', 'checker');

-- CreateTable
CREATE TABLE "event" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "location" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "sales_open_at" TIMESTAMPTZ(6) NOT NULL,
    "sales_close_at" TIMESTAMPTZ(6) NOT NULL,
    "buyer_limit" INTEGER NOT NULL DEFAULT 20,
    "price" INTEGER NOT NULL DEFAULT 100000,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "staff_role" NOT NULL,
    "password_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_assignment" (
    "event_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_assignment_pkey" PRIMARY KEY ("event_id","staff_id")
);

-- CreateTable
CREATE TABLE "event_buyer_limit_change" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "event_id" UUID NOT NULL,
    "changed_by" UUID NOT NULL,
    "old_limit" INTEGER NOT NULL,
    "new_limit" INTEGER NOT NULL,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_buyer_limit_change_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_email_key" ON "staff"("email");

-- CreateIndex
CREATE INDEX "event_assignment_staff_id_idx" ON "event_assignment"("staff_id");

-- CreateIndex
CREATE INDEX "event_buyer_limit_change_event_id_changed_at_idx" ON "event_buyer_limit_change"("event_id", "changed_at");

-- CreateIndex
CREATE INDEX "event_buyer_limit_change_changed_by_idx" ON "event_buyer_limit_change"("changed_by");

-- AddForeignKey
ALTER TABLE "event_assignment" ADD CONSTRAINT "event_assignment_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_assignment" ADD CONSTRAINT "event_assignment_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_buyer_limit_change" ADD CONSTRAINT "event_buyer_limit_change_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_buyer_limit_change" ADD CONSTRAINT "event_buyer_limit_change_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Value rules Prisma cannot express (D-16). The buyer limit sits between 1 and the EVENT's capacity (D-07), which
-- also keeps the capacity at least 1;
-- the sales window closes after it opens (§2.1); emails are kept lower-case so uniqueness ignores case.
ALTER TABLE "event"
  ADD CONSTRAINT "event_name_present" CHECK (length(btrim("name")) > 0),
  ADD CONSTRAINT "event_location_present" CHECK (length(btrim("location")) > 0),
  ADD CONSTRAINT "event_sales_window" CHECK ("sales_close_at" > "sales_open_at"),
  ADD CONSTRAINT "event_buyer_limit_range" CHECK ("buyer_limit" BETWEEN 1 AND "capacity"),
  ADD CONSTRAINT "event_price_positive" CHECK ("price" > 0);

ALTER TABLE "staff"
  ADD CONSTRAINT "staff_email_lower" CHECK ("email" = lower("email")),
  ADD CONSTRAINT "staff_email_present" CHECK (length(btrim("email")) > 0),
  ADD CONSTRAINT "staff_name_present" CHECK (length(btrim("name")) > 0);

ALTER TABLE "event_buyer_limit_change"
  ADD CONSTRAINT "event_buyer_limit_change_values" CHECK ("old_limit" >= 1 AND "new_limit" >= 1 AND "old_limit" <> "new_limit");
