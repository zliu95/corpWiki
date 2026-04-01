-- DropForeignKey
ALTER TABLE "analysis_jobs" DROP CONSTRAINT "analysis_jobs_book_id_fkey";

-- DropForeignKey
ALTER TABLE "source_assets" DROP CONSTRAINT "source_assets_book_id_fkey";

-- DropForeignKey
ALTER TABLE "trusted_documents" DROP CONSTRAINT "trusted_documents_book_id_fkey";

-- DropIndex
DROP INDEX "analysis_jobs_book_id_status_created_at_idx";

-- DropIndex
DROP INDEX "source_assets_book_id_created_at_idx";

-- DropIndex
DROP INDEX "trusted_documents_book_id_status_is_active_idx";

-- AlterTable
ALTER TABLE "analysis_jobs" DROP COLUMN "book_id";

-- AlterTable
ALTER TABLE "source_assets" DROP COLUMN "book_id";

-- AlterTable
ALTER TABLE "trusted_documents" DROP COLUMN "book_id";

-- CreateIndex
CREATE INDEX "analysis_jobs_status_created_at_idx" ON "analysis_jobs"("status", "created_at");
