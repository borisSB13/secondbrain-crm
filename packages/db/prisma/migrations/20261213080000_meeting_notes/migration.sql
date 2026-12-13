-- Notes de RDV : titre, corps Markdown et brief IA sur les interactions ; brouillons à sauvegarde automatique.
ALTER TABLE "interactions" ADD COLUMN "title" TEXT NOT NULL DEFAULT '';
ALTER TABLE "interactions" ADD COLUMN "body" TEXT NOT NULL DEFAULT '';
ALTER TABLE "interactions" ADD COLUMN "brief" TEXT NOT NULL DEFAULT '';

CREATE TABLE "note_drafts" (
    "id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "user_code" TEXT NOT NULL,
    "interaction_id" TEXT,
    "title" TEXT NOT NULL DEFAULT '',
    "date" DATE NOT NULL,
    "participant_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "body" TEXT NOT NULL DEFAULT '',
    "brief" TEXT NOT NULL DEFAULT '',
    "with_brief" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "note_drafts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "note_drafts_contact_id_user_code_idx" ON "note_drafts"("contact_id", "user_code");
