-- Module Pipeline : opportunités commerciales et journal de leurs changements.
CREATE TABLE "deals" (
    "id" TEXT NOT NULL,
    "legacy_id" TEXT,
    "name" TEXT NOT NULL,
    "account_id" TEXT,
    "owner_code" TEXT NOT NULL DEFAULT '',
    "stage" TEXT NOT NULL DEFAULT '1. Discovery',
    "year" INTEGER,
    "quarter" TEXT NOT NULL DEFAULT '',
    "ps" DOUBLE PRECISION,
    "arr" DOUBLE PRECISION,
    "notes" TEXT NOT NULL DEFAULT '',
    "contact_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_by" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    CONSTRAINT "deals_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "deals_legacy_id_key" ON "deals"("legacy_id");
CREATE INDEX "deals_account_id_idx" ON "deals"("account_id");
CREATE INDEX "deals_stage_idx" ON "deals"("stage");
CREATE INDEX "deals_year_quarter_idx" ON "deals"("year", "quarter");
ALTER TABLE "deals" ADD CONSTRAINT "deals_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "deal_history" (
    "id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_code" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL,
    "from" TEXT NOT NULL DEFAULT '',
    "to" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "deal_history_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "deal_history_deal_id_at_idx" ON "deal_history"("deal_id", "at");
ALTER TABLE "deal_history" ADD CONSTRAINT "deal_history_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
