-- AlterTable
ALTER TABLE "app_settings" ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateTable
CREATE TABLE "trusted_document_artifacts" (
    "id" UUID NOT NULL,
    "trusted_document_id" UUID NOT NULL,
    "artifact_key" VARCHAR(128) NOT NULL,
    "artifact_type" VARCHAR(32) NOT NULL,
    "uri" TEXT NOT NULL,
    "description" TEXT,
    "metadata_json" JSONB,
    "interpretation_status" "job_status" NOT NULL DEFAULT 'pending',
    "interpretation_text" TEXT,
    "interpretation_json" JSONB,
    "interpreted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "trusted_document_artifacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "artifact_interpretation_jobs" (
    "id" UUID NOT NULL,
    "trusted_document_id" UUID NOT NULL,
    "artifact_id" UUID NOT NULL,
    "status" "job_status" NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "payload" JSONB,
    "triggered_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "artifact_interpretation_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "trusted_document_artifacts_trusted_document_id_interpretati_idx" ON "trusted_document_artifacts"("trusted_document_id", "interpretation_status");

-- CreateIndex
CREATE UNIQUE INDEX "trusted_document_artifacts_trusted_document_id_artifact_key_key" ON "trusted_document_artifacts"("trusted_document_id", "artifact_key");

-- CreateIndex
CREATE INDEX "artifact_interpretation_jobs_status_created_at_idx" ON "artifact_interpretation_jobs"("status", "created_at");

-- CreateIndex
CREATE INDEX "artifact_interpretation_jobs_trusted_document_id_status_cre_idx" ON "artifact_interpretation_jobs"("trusted_document_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "artifact_interpretation_jobs_artifact_id_created_at_idx" ON "artifact_interpretation_jobs"("artifact_id", "created_at");

-- AddForeignKey
ALTER TABLE "trusted_document_artifacts" ADD CONSTRAINT "trusted_document_artifacts_trusted_document_id_fkey" FOREIGN KEY ("trusted_document_id") REFERENCES "trusted_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artifact_interpretation_jobs" ADD CONSTRAINT "artifact_interpretation_jobs_trusted_document_id_fkey" FOREIGN KEY ("trusted_document_id") REFERENCES "trusted_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artifact_interpretation_jobs" ADD CONSTRAINT "artifact_interpretation_jobs_artifact_id_fkey" FOREIGN KEY ("artifact_id") REFERENCES "trusted_document_artifacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artifact_interpretation_jobs" ADD CONSTRAINT "artifact_interpretation_jobs_triggered_by_fkey" FOREIGN KEY ("triggered_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
