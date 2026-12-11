-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('reserved', 'paid', 'expired');

-- CreateTable
CREATE TABLE "order" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "event_id" UUID NOT NULL,
    "last_name" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "order_status" NOT NULL DEFAULT 'reserved',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "token_hash" TEXT NOT NULL,
    "ip_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "order_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "order_token_hash_key" ON "order"("token_hash");

-- CreateIndex
CREATE INDEX "order_event_id_phone_idx" ON "order"("event_id", "phone");

-- CreateIndex
CREATE INDEX "order_event_id_status_expires_at_idx" ON "order"("event_id", "status", "expires_at");

-- CreateIndex
CREATE INDEX "order_ip_key_created_at_idx" ON "order"("ip_key", "created_at");

-- AddForeignKey
ALTER TABLE "order" ADD CONSTRAINT "order_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules the database keeps (D-16). Prisma does not introspect CHECK constraints.
ALTER TABLE "order"
  ADD CONSTRAINT "order_quantity_positive" CHECK ("quantity" >= 1),
  ADD CONSTRAINT "order_unit_price_positive" CHECK ("unit_price" > 0),
  -- bigint so a huge product fails this check instead of overflowing int4 with a 500.
  ADD CONSTRAINT "order_amount_total" CHECK ("amount"::bigint = "quantity"::bigint * "unit_price"),
  ADD CONSTRAINT "order_phone_normalized" CHECK ("phone" ~ '^[0-9]{8}$'),
  ADD CONSTRAINT "order_email_lower" CHECK ("email" = lower("email") AND length(btrim("email")) > 0),
  ADD CONSTRAINT "order_names_present" CHECK (length(btrim("last_name")) > 0 AND length(btrim("first_name")) > 0),
  ADD CONSTRAINT "order_hold_after_creation" CHECK ("expires_at" > "created_at"),
  -- Only SHA-256 hex digests: a raw token or IP stored by mistake is refused (D-22, D-23).
  ADD CONSTRAINT "order_token_hash_hex" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "order_ip_key_hex" CHECK ("ip_key" ~ '^[0-9a-f]{64}$');
