-- Module Outreach (campaigns email + LinkedIn intégrées au CRM) et colonnes CRM associées.
ALTER TABLE "contacts" ADD COLUMN "do_not_contact" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "contact_events" ADD COLUMN "participation" TEXT NOT NULL DEFAULT '';
ALTER TABLE "call_list_entries"
  ADD COLUMN "source" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "campaign_id" TEXT,
  ADD COLUMN "campaign_name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "step" INTEGER,
  ADD COLUMN "script" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "window_end" DATE,
  ADD COLUMN "max_attempts" INTEGER,
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "outreach_templates" (
    "id" TEXT NOT NULL,
    "legacy_key" TEXT,
    "name" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT '',
    "targets" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "anchor" JSONB,
    "rules" JSONB NOT NULL DEFAULT '{}',
    "steps" JSONB NOT NULL DEFAULT '[]',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "outreach_templates_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "outreach_templates_legacy_key_key" ON "outreach_templates"("legacy_key");

CREATE TABLE "outreach_campaigns" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "template_id" TEXT,
    "template_name" TEXT NOT NULL DEFAULT '',
    "sender" TEXT NOT NULL DEFAULT 'owner',
    "purpose" TEXT NOT NULL DEFAULT '',
    "targets" TEXT NOT NULL DEFAULT '',
    "anchor" JSONB,
    "rules" JSONB NOT NULL DEFAULT '{}',
    "steps" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "start_date" DATE,
    "criteria" JSONB,
    "source_label" TEXT NOT NULL DEFAULT '',
    "dry_run" BOOLEAN NOT NULL DEFAULT true,
    "change_log" JSONB NOT NULL DEFAULT '[]',
    "created_by" TEXT NOT NULL DEFAULT '',
    "launched_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "outreach_campaigns_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "outreach_campaigns_status_idx" ON "outreach_campaigns"("status");
ALTER TABLE "outreach_campaigns" ADD CONSTRAINT "outreach_campaigns_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "outreach_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "outreach_prospects" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "owner_code" TEXT NOT NULL DEFAULT '',
    "sender_code" TEXT NOT NULL DEFAULT '',
    "step" INTEGER NOT NULL DEFAULT 0,
    "state" TEXT NOT NULL DEFAULT 'active',
    "stop_reason" TEXT NOT NULL DEFAULT '',
    "shift_days" INTEGER NOT NULL DEFAULT 0,
    "versions" JSONB NOT NULL DEFAULT '{}',
    "branch" JSONB NOT NULL DEFAULT '{}',
    "base_date" DATE NOT NULL,
    "invite_sent_at" TIMESTAMP(3),
    "connected_at" TIMESTAMP(3),
    "paused_until" TIMESTAMP(3),
    "email_bounced" BOOLEAN NOT NULL DEFAULT false,
    "call_connected" BOOLEAN NOT NULL DEFAULT false,
    "added_manually" BOOLEAN NOT NULL DEFAULT false,
    "provider_chat_id" TEXT,
    "provider_thread_id" TEXT,
    "imported_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "outreach_prospects_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "outreach_prospects_campaign_id_contact_id_key" ON "outreach_prospects"("campaign_id", "contact_id");
CREATE INDEX "outreach_prospects_contact_id_idx" ON "outreach_prospects"("contact_id");
CREATE INDEX "outreach_prospects_state_idx" ON "outreach_prospects"("state");
ALTER TABLE "outreach_prospects" ADD CONSTRAINT "outreach_prospects_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "outreach_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "outreach_prospects" ADD CONSTRAINT "outreach_prospects_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "outreach_overrides" (
    "id" TEXT NOT NULL,
    "prospect_id" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "subject" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "outreach_overrides_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "outreach_overrides_prospect_id_step_key" ON "outreach_overrides"("prospect_id", "step");
ALTER TABLE "outreach_overrides" ADD CONSTRAINT "outreach_overrides_prospect_id_fkey" FOREIGN KEY ("prospect_id") REFERENCES "outreach_prospects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "outreach_sends" (
    "id" TEXT NOT NULL,
    "prospect_id" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "channel" TEXT NOT NULL,
    "sender_code" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'queued',
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "locked_at" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "provider_message_id" TEXT,
    "provider_thread_id" TEXT,
    "subject" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "error" TEXT NOT NULL DEFAULT '',
    "dry_run" BOOLEAN NOT NULL DEFAULT false,
    "interaction_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "outreach_sends_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "outreach_sends_prospect_id_step_key" ON "outreach_sends"("prospect_id", "step");
CREATE INDEX "outreach_sends_status_scheduled_at_idx" ON "outreach_sends"("status", "scheduled_at");
CREATE INDEX "outreach_sends_sender_code_sent_at_idx" ON "outreach_sends"("sender_code", "sent_at");
ALTER TABLE "outreach_sends" ADD CONSTRAINT "outreach_sends_prospect_id_fkey" FOREIGN KEY ("prospect_id") REFERENCES "outreach_prospects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "outreach_tasks" (
    "id" TEXT NOT NULL,
    "prospect_id" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "owner_code" TEXT NOT NULL DEFAULT '',
    "due_at" TIMESTAMP(3) NOT NULL,
    "done_at" TIMESTAMP(3),
    "skipped_at" TIMESTAMP(3),
    "text" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "outreach_tasks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "outreach_tasks_prospect_id_step_key" ON "outreach_tasks"("prospect_id", "step");
CREATE INDEX "outreach_tasks_owner_code_done_at_skipped_at_idx" ON "outreach_tasks"("owner_code", "done_at", "skipped_at");
ALTER TABLE "outreach_tasks" ADD CONSTRAINT "outreach_tasks_prospect_id_fkey" FOREIGN KEY ("prospect_id") REFERENCES "outreach_prospects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "outreach_accounts" (
    "id" TEXT NOT NULL,
    "owner_code" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'unipile',
    "provider_account_id" TEXT NOT NULL DEFAULT '',
    "label" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "ramp_start" DATE,
    "last_error" TEXT NOT NULL DEFAULT '',
    "connected_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "outreach_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "outreach_accounts_owner_code_channel_key" ON "outreach_accounts"("owner_code", "channel");

CREATE TABLE "outreach_inbox" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT '',
    "payload" JSONB NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),
    "error" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "outreach_inbox_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "outreach_inbox_processed_at_idx" ON "outreach_inbox"("processed_at");
