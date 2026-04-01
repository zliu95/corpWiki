ALTER TABLE "trusted_document_fragments"
ADD COLUMN "sequence_index" INTEGER NOT NULL DEFAULT 0;

WITH ordered AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY trusted_document_id
      ORDER BY created_at ASC, id ASC
    ) - 1 AS seq
  FROM "trusted_document_fragments"
)
UPDATE "trusted_document_fragments" t
SET "sequence_index" = ordered.seq
FROM ordered
WHERE ordered.id = t.id;

CREATE INDEX "trusted_document_fragments_trusted_document_id_sequence_index_idx"
ON "trusted_document_fragments"("trusted_document_id", "sequence_index");
