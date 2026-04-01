-- AlterTable
ALTER TABLE "trusted_document_fragments" ADD COLUMN     "artifact_refs" JSONB,
ADD COLUMN     "heading_path" JSONB,
ADD COLUMN     "locator_ref" VARCHAR(255);

-- AlterTable
ALTER TABLE "trusted_documents" ADD COLUMN     "normalization_version" VARCHAR(64),
ADD COLUMN     "normalized_artifacts_json" JSONB,
ADD COLUMN     "normalized_content" TEXT,
ADD COLUMN     "normalized_format" VARCHAR(64);
