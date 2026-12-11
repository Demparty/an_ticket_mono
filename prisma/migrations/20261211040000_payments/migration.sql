-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('pending', 'paid', 'mismatch');

-- CreateTable
CREATE TABLE "payment" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "order_id" UUID NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "payment_status" NOT NULL DEFAULT 'pending',
    "qr_text" TEXT NOT NULL,
    "qr_image" TEXT NOT NULL,
    "urls" JSONB NOT NULL,
    "invoice_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "paid_amount" INTEGER,
    "paid_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_order_id_key" ON "payment"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_invoice_id_key" ON "payment"("invoice_id");

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules the database keeps (D-16). Prisma does not introspect CHECK constraints.
ALTER TABLE "payment"
  ADD CONSTRAINT "payment_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "payment_invoice_id_present" CHECK (length(btrim("invoice_id")) > 0),
  ADD CONSTRAINT "payment_urls_array" CHECK (jsonb_typeof("urls") = 'array'),
  -- Money is recorded only once Verify.MN confirmed it, and then both the amount and the time are known.
  ADD CONSTRAINT "payment_confirmed_fields" CHECK (
    ("status" = 'pending' AND "paid_amount" IS NULL AND "paid_at" IS NULL)
    OR ("status" <> 'pending' AND "paid_amount" > 0 AND "paid_at" IS NOT NULL)
  ),
  -- A paid payment is exactly the invoiced amount; any other amount is a mismatch for the admin (D-24).
  ADD CONSTRAINT "payment_paid_amount_matches" CHECK ("status" <> 'paid' OR "paid_amount" = "amount");
