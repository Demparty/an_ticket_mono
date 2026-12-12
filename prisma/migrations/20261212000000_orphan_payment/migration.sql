CREATE TABLE "orphan_payment" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "invoice_id" TEXT NOT NULL,
    "order_id" UUID NOT NULL,
    "paid_amount" INTEGER NOT NULL,
    "paid_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "orphan_payment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "orphan_payment_paid_amount_positive" CHECK ("paid_amount" > 0)
);

CREATE UNIQUE INDEX "orphan_payment_invoice_id_key" ON "orphan_payment"("invoice_id");
CREATE INDEX "orphan_payment_order_id_idx" ON "orphan_payment"("order_id");

ALTER TABLE "orphan_payment" ADD CONSTRAINT "orphan_payment_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
