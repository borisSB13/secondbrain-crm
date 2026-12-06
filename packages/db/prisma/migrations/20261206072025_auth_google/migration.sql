-- AlterTable
ALTER TABLE "users" ADD COLUMN     "google_connected_at" TIMESTAMP(3),
ADD COLUMN     "google_scope" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "last_login_at" TIMESTAMP(3);
