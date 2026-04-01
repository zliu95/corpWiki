-- DropForeignKey
ALTER TABLE "analysis_jobs" DROP CONSTRAINT "analysis_jobs_book_id_fkey";

-- DropForeignKey
ALTER TABLE "review_tasks" DROP CONSTRAINT "review_tasks_book_id_fkey";

-- DropForeignKey
ALTER TABLE "source_assets" DROP CONSTRAINT "source_assets_book_id_fkey";

-- DropForeignKey
ALTER TABLE "trusted_documents" DROP CONSTRAINT "trusted_documents_book_id_fkey";

-- DropIndex
DROP INDEX "trusted_document_fragments_embedding_idx";

-- DropIndex
DROP INDEX "trusted_document_fragments_locator_gin_idx";

-- AlterTable
ALTER TABLE "analysis_jobs" ALTER COLUMN "book_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "review_tasks" ALTER COLUMN "book_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "source_assets" ALTER COLUMN "book_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "trusted_documents" ALTER COLUMN "book_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "book_trusted_documents" (
    "id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "trusted_document_id" UUID NOT NULL,
    "linked_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "book_trusted_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "book_trusted_documents_trusted_document_id_idx" ON "book_trusted_documents"("trusted_document_id");

-- CreateIndex
CREATE INDEX "book_trusted_documents_book_id_created_at_idx" ON "book_trusted_documents"("book_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "book_trusted_documents_book_id_trusted_document_id_key" ON "book_trusted_documents"("book_id", "trusted_document_id");

-- AddForeignKey
ALTER TABLE "source_assets" ADD CONSTRAINT "source_assets_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trusted_documents" ADD CONSTRAINT "trusted_documents_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_tasks" ADD CONSTRAINT "review_tasks_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_trusted_documents" ADD CONSTRAINT "book_trusted_documents_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_trusted_documents" ADD CONSTRAINT "book_trusted_documents_trusted_document_id_fkey" FOREIGN KEY ("trusted_document_id") REFERENCES "trusted_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_trusted_documents" ADD CONSTRAINT "book_trusted_documents_linked_by_fkey" FOREIGN KEY ("linked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
