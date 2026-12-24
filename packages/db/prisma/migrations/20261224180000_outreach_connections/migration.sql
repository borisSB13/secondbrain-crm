-- Acceptations d'invitation LinkedIn hors campaign (Chasse › Voice note).
CREATE TABLE "outreach_connections" (
  "id" TEXT NOT NULL,
  "owner_code" TEXT NOT NULL,
  "provider_id" TEXT NOT NULL DEFAULT '',
  "name" TEXT NOT NULL DEFAULT '',
  "headline" TEXT NOT NULL DEFAULT '',
  "linkedin_url" TEXT NOT NULL DEFAULT '',
  "contact_id" TEXT,
  "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "done_at" TIMESTAMP(3),
  "dismissed_at" TIMESTAMP(3),
  CONSTRAINT "outreach_connections_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "outreach_connections_owner_code_linkedin_url_key" ON "outreach_connections"("owner_code", "linkedin_url");
CREATE INDEX "outreach_connections_owner_code_done_at_dismissed_at_idx" ON "outreach_connections"("owner_code", "done_at", "dismissed_at");
