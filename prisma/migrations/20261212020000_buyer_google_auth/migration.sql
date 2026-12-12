-- Buyer identity (D-45)
CREATE TABLE "buyer" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "google_sub" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "email_verified" BOOLEAN NOT NULL DEFAULT false,
  "name" TEXT,
  "picture" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "buyer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "buyer_google_sub_key" ON "buyer"("google_sub");
CREATE INDEX "buyer_email_idx" ON "buyer"("email");

CREATE TABLE "buyer_session" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "buyer_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "absolute_expires_at" TIMESTAMPTZ(6) NOT NULL,
  "revoked_at" TIMESTAMPTZ(6),
  CONSTRAINT "buyer_session_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "buyer_session_buyer_id_idx" ON "buyer_session"("buyer_id");
ALTER TABLE "buyer_session" ADD CONSTRAINT "buyer_session_buyer_id_fkey"
  FOREIGN KEY ("buyer_id") REFERENCES "buyer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "buyer_refresh_token" (
  "hash" TEXT NOT NULL,
  "session_id" UUID NOT NULL,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "used_at" TIMESTAMPTZ(6),
  CONSTRAINT "buyer_refresh_token_pkey" PRIMARY KEY ("hash")
);

CREATE INDEX "buyer_refresh_token_session_id_idx" ON "buyer_refresh_token"("session_id");
ALTER TABLE "buyer_refresh_token" ADD CONSTRAINT "buyer_refresh_token_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "buyer_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Link orders to buyer (nullable for legacy rows)
ALTER TABLE "order" ADD COLUMN "buyer_id" UUID;
CREATE INDEX "order_buyer_id_idx" ON "order"("buyer_id");
ALTER TABLE "order" ADD CONSTRAINT "order_buyer_id_fkey"
  FOREIGN KEY ("buyer_id") REFERENCES "buyer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
