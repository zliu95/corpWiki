-- CreateTable
CREATE TABLE "trusted_document_source_blocks" (
    "id" UUID NOT NULL,
    "trusted_document_id" UUID NOT NULL,
    "order_index" INTEGER NOT NULL DEFAULT 0,
    "block_type" "paragraph_block_type" NOT NULL DEFAULT 'content',
    "content_format" VARCHAR(32) NOT NULL DEFAULT 'markdown',
    "content" TEXT,
    "summary" TEXT,
    "heading_path" JSONB,
    "locator_ref" VARCHAR(255),
    "artifact_refs" JSONB,
    "locator" JSONB NOT NULL,
    "token_count" INTEGER,
    "metadata_json" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "trusted_document_source_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "trusted_document_source_blocks_trusted_document_id_idx" ON "trusted_document_source_blocks"("trusted_document_id");

-- CreateIndex
CREATE INDEX "trusted_document_source_blocks_trusted_document_id_order_in_idx" ON "trusted_document_source_blocks"("trusted_document_id", "order_index");

-- AddForeignKey
ALTER TABLE "trusted_document_source_blocks" ADD CONSTRAINT "trusted_document_source_blocks_trusted_document_id_fkey" FOREIGN KEY ("trusted_document_id") REFERENCES "trusted_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "trusted_document_fragments_trusted_document_id_sequence_index_i" RENAME TO "trusted_document_fragments_trusted_document_id_sequence_ind_idx";
