-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(4) NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "google_refresh_token_enc" TEXT,
    "granola_api_key_enc" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "region" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT '',
    "owner_code" TEXT NOT NULL DEFAULT '',
    "is_target" BOOLEAN NOT NULL DEFAULT false,
    "is_qualified" BOOLEAN NOT NULL DEFAULT false,
    "employees" INTEGER,
    "field_reps" INTEGER,
    "segment" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT '0. Unknown',
    "industry" TEXT NOT NULL DEFAULT '',
    "crm_in_place" TEXT NOT NULL DEFAULT '',
    "nba_tool" TEXT NOT NULL DEFAULT '',
    "rfp_tool" TEXT NOT NULL DEFAULT '',
    "voice_reporting" TEXT NOT NULL DEFAULT '',
    "marketing_tool" TEXT NOT NULL DEFAULT '',
    "is_stub" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT NOT NULL DEFAULT '',
    "notion_pages" JSONB NOT NULL DEFAULT '[]',
    "notion_none" BOOLEAN NOT NULL DEFAULT false,
    "notion_notes_cache" JSONB,
    "suggestions" JSONB,
    "suggestions_dismissed" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "import_id" TEXT,
    "extra" JSONB NOT NULL DEFAULT '{}',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contacts" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "first_name" TEXT NOT NULL DEFAULT '',
    "last_name" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "phone2" TEXT NOT NULL DEFAULT '',
    "bad_phones" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "bad_emails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "linkedin_url" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'Pas adressé',
    "approach_channel" TEXT NOT NULL DEFAULT '',
    "approached_by" TEXT NOT NULL DEFAULT '',
    "job_category" TEXT NOT NULL DEFAULT '',
    "is_key_people" BOOLEAN NOT NULL DEFAULT false,
    "campaign" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "city_country" TEXT NOT NULL DEFAULT '',
    "manager_id" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "gmail_meta" JSONB,
    "enrich_meta" JSONB,
    "import_meta" JSONB,
    "search_text" TEXT NOT NULL DEFAULT '',
    "extra" JSONB NOT NULL DEFAULT '{}',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "legacy_key" TEXT NOT NULL,
    "date_from" DATE,
    "date_to" DATE,
    "color" TEXT NOT NULL DEFAULT '',
    "sort" INTEGER NOT NULL DEFAULT 0,
    "extra" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_events" (
    "contact_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "met" JSONB,
    "followup" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contact_events_pkey" PRIMARY KEY ("contact_id","event_id")
);

-- CreateTable
CREATE TABLE "call_list_entries" (
    "id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "owner_code" TEXT NOT NULL,
    "callback_date" DATE,
    "note" TEXT NOT NULL DEFAULT '',
    "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "call_list_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_event_tracking" (
    "account_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "who" TEXT NOT NULL DEFAULT '',
    "added_manually" BOOLEAN NOT NULL DEFAULT false,
    "data" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_event_tracking_pkey" PRIMARY KEY ("account_id","event_id")
);

-- CreateTable
CREATE TABLE "interactions" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" TEXT NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "notion_url" TEXT NOT NULL DEFAULT '',
    "author_code" TEXT NOT NULL DEFAULT '',
    "call_outcome" TEXT,
    "second_meeting_date" DATE,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "granola_id" TEXT,
    "edited_at" TIMESTAMP(3),
    "extra" JSONB NOT NULL DEFAULT '{}',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "interactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interaction_participants" (
    "interaction_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "interaction_participants_pkey" PRIMARY KEY ("interaction_id","contact_id")
);

-- CreateTable
CREATE TABLE "notion_note_links" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "page_key" TEXT NOT NULL,
    "contact_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notion_note_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "granola_meetings" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "account_id" TEXT,
    "contact_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "candidate_account_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "title" TEXT NOT NULL DEFAULT '',
    "date" DATE,
    "summary" TEXT NOT NULL DEFAULT '',
    "external_emails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notion_url" TEXT NOT NULL DEFAULT '',
    "reason" TEXT NOT NULL DEFAULT '',
    "owner_code" TEXT NOT NULL DEFAULT '',
    "fetched_at" TIMESTAMP(3),
    "processed_at" TIMESTAMP(3),
    "extra" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "granola_meetings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_photos" (
    "id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "blob_url" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT '',
    "by" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),

    CONSTRAINT "event_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_assignments" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "owner_code" TEXT NOT NULL,
    "contact_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "value_lists" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '',
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "sort" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "value_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "value_aliases" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "old_value" TEXT NOT NULL,
    "new_value" TEXT NOT NULL,

    CONSTRAINT "value_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "import_runs" (
    "id" TEXT NOT NULL,
    "file" TEXT NOT NULL DEFAULT '',
    "by_code" TEXT NOT NULL DEFAULT '',
    "event_id" TEXT NOT NULL DEFAULT '',
    "event_created" BOOLEAN NOT NULL DEFAULT false,
    "accounts_added" INTEGER NOT NULL DEFAULT 0,
    "contacts_added" INTEGER NOT NULL DEFAULT 0,
    "merged" INTEGER NOT NULL DEFAULT 0,
    "merge_details" JSONB NOT NULL DEFAULT '{}',
    "ran_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "import_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" BIGSERIAL NOT NULL,
    "user_code" TEXT NOT NULL DEFAULT '',
    "entity" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "batch_id" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_summaries" (
    "id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "generated_by" TEXT NOT NULL DEFAULT '',
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_runs" (
    "id" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'default',
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "duration_ms" INTEGER,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_archives" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "exported_at" TIMESTAMP(3),
    "blob_url" TEXT NOT NULL DEFAULT '',
    "report" JSONB NOT NULL,
    "imported_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_archives_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_code_key" ON "users"("code");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "accounts_owner_code_idx" ON "accounts"("owner_code");

-- CreateIndex
CREATE INDEX "accounts_status_idx" ON "accounts"("status");

-- CreateIndex
CREATE INDEX "accounts_country_idx" ON "accounts"("country");

-- CreateIndex
CREATE INDEX "accounts_deleted_at_idx" ON "accounts"("deleted_at");

-- CreateIndex
CREATE INDEX "contacts_account_id_idx" ON "contacts"("account_id");

-- CreateIndex
CREATE INDEX "contacts_status_idx" ON "contacts"("status");

-- CreateIndex
CREATE INDEX "contacts_job_category_idx" ON "contacts"("job_category");

-- CreateIndex
CREATE INDEX "contacts_country_idx" ON "contacts"("country");

-- CreateIndex
CREATE INDEX "contacts_campaign_idx" ON "contacts"("campaign");

-- CreateIndex
CREATE INDEX "contacts_city_idx" ON "contacts"("city");

-- CreateIndex
CREATE INDEX "contacts_email_idx" ON "contacts"("email");

-- CreateIndex
CREATE INDEX "contacts_deleted_at_idx" ON "contacts"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "events_legacy_key_key" ON "events"("legacy_key");

-- CreateIndex
CREATE INDEX "contact_events_event_id_idx" ON "contact_events"("event_id");

-- CreateIndex
CREATE INDEX "call_list_entries_owner_code_callback_date_idx" ON "call_list_entries"("owner_code", "callback_date");

-- CreateIndex
CREATE UNIQUE INDEX "call_list_entries_contact_id_owner_code_key" ON "call_list_entries"("contact_id", "owner_code");

-- CreateIndex
CREATE INDEX "interactions_account_id_date_idx" ON "interactions"("account_id", "date");

-- CreateIndex
CREATE INDEX "interactions_date_idx" ON "interactions"("date");

-- CreateIndex
CREATE INDEX "interactions_type_idx" ON "interactions"("type");

-- CreateIndex
CREATE INDEX "interactions_granola_id_idx" ON "interactions"("granola_id");

-- CreateIndex
CREATE INDEX "interactions_deleted_at_idx" ON "interactions"("deleted_at");

-- CreateIndex
CREATE INDEX "interaction_participants_contact_id_idx" ON "interaction_participants"("contact_id");

-- CreateIndex
CREATE UNIQUE INDEX "notion_note_links_account_id_page_key_key" ON "notion_note_links"("account_id", "page_key");

-- CreateIndex
CREATE INDEX "granola_meetings_status_idx" ON "granola_meetings"("status");

-- CreateIndex
CREATE INDEX "event_photos_expires_at_idx" ON "event_photos"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "event_photos_contact_id_event_id_key" ON "event_photos"("contact_id", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "event_assignments_event_id_owner_code_key" ON "event_assignments"("event_id", "owner_code");

-- CreateIndex
CREATE UNIQUE INDEX "value_lists_kind_value_key" ON "value_lists"("kind", "value");

-- CreateIndex
CREATE UNIQUE INDEX "value_aliases_kind_old_value_key" ON "value_aliases"("kind", "old_value");

-- CreateIndex
CREATE INDEX "audit_log_at_idx" ON "audit_log"("at");

-- CreateIndex
CREATE INDEX "audit_log_entity_entity_id_idx" ON "audit_log"("entity", "entity_id");

-- CreateIndex
CREATE INDEX "audit_log_batch_id_idx" ON "audit_log"("batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_summaries_entity_entity_id_kind_key" ON "ai_summaries"("entity", "entity_id", "kind");

-- CreateIndex
CREATE INDEX "ai_runs_feature_at_idx" ON "ai_runs"("feature", "at");

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_events" ADD CONSTRAINT "contact_events_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_events" ADD CONSTRAINT "contact_events_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_list_entries" ADD CONSTRAINT "call_list_entries_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_event_tracking" ADD CONSTRAINT "account_event_tracking_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_event_tracking" ADD CONSTRAINT "account_event_tracking_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interactions" ADD CONSTRAINT "interactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interaction_participants" ADD CONSTRAINT "interaction_participants_interaction_id_fkey" FOREIGN KEY ("interaction_id") REFERENCES "interactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interaction_participants" ADD CONSTRAINT "interaction_participants_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notion_note_links" ADD CONSTRAINT "notion_note_links_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "granola_meetings" ADD CONSTRAINT "granola_meetings_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_photos" ADD CONSTRAINT "event_photos_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_photos" ADD CONSTRAINT "event_photos_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_assignments" ADD CONSTRAINT "event_assignments_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
