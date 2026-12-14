-- Migration des notes Notion vers des notes de RDV natives : une ligne par page Notion, rapprochement proposé puis validé dans Admin.
CREATE TABLE "notion_migrations" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "url" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL DEFAULT '',
    "date" DATE,
    "date_source" TEXT NOT NULL DEFAULT 'none',
    "body_html" TEXT NOT NULL DEFAULT '',
    "body_text" TEXT NOT NULL DEFAULT '',
    "contact_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "action" TEXT NOT NULL DEFAULT 'create',
    "target_ix_id" TEXT,
    "target_title" TEXT NOT NULL DEFAULT '',
    "confidence" TEXT NOT NULL DEFAULT 'low',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "error" TEXT NOT NULL DEFAULT '',
    "interaction_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "applied_at" TIMESTAMP(3),
    CONSTRAINT "notion_migrations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "notion_migrations_status_idx" ON "notion_migrations"("status");
CREATE INDEX "notion_migrations_account_id_idx" ON "notion_migrations"("account_id");
ALTER TABLE "notion_migrations" ADD CONSTRAINT "notion_migrations_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
