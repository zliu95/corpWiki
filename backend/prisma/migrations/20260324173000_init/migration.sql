-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "vector";

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('viewer', 'editor');

-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('active', 'disabled');

-- CreateEnum
CREATE TYPE "book_status" AS ENUM ('active', 'archived');

-- CreateEnum
CREATE TYPE "book_node_type" AS ENUM ('group', 'section', 'entry_ref', 'placeholder');

-- CreateEnum
CREATE TYPE "entry_status" AS ENUM ('active', 'archived', 'deleted');

-- CreateEnum
CREATE TYPE "revision_status" AS ENUM ('draft', 'pending_review', 'approved', 'archived', 'rejected');

-- CreateEnum
CREATE TYPE "paragraph_block_type" AS ENUM ('paragraph', 'note', 'quote', 'warning');

-- CreateEnum
CREATE TYPE "paragraph_block_status" AS ENUM ('active', 'archived', 'deleted');

-- CreateEnum
CREATE TYPE "paragraph_change_type" AS ENUM ('insert', 'rewrite', 'reorder');

-- CreateEnum
CREATE TYPE "source_asset_type" AS ENUM ('pdf', 'doc', 'docx', 'txt', 'web', 'image', 'audio', 'video');

-- CreateEnum
CREATE TYPE "source_asset_status" AS ENUM ('uploaded', 'processed', 'failed', 'disabled');

-- CreateEnum
CREATE TYPE "trusted_document_type" AS ENUM ('pdf', 'doc', 'docx', 'txt', 'web_snapshot', 'ocr_text', 'transcript');

-- CreateEnum
CREATE TYPE "trusted_document_status" AS ENUM ('draft', 'pending_review', 'approved', 'disabled');

-- CreateEnum
CREATE TYPE "fragment_type" AS ENUM ('text', 'table', 'diagram', 'transcript');

-- CreateEnum
CREATE TYPE "evidence_binding_type" AS ENUM ('inherited', 'new', 'mixed');

-- CreateEnum
CREATE TYPE "job_status" AS ENUM ('pending', 'running', 'completed', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "review_target_type" AS ENUM ('entry_title_revision', 'paragraph_version', 'trusted_document');

-- CreateEnum
CREATE TYPE "review_task_status" AS ENUM ('pending', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "review_decision" AS ENUM ('approve', 'reject');

-- CreateEnum
CREATE TYPE "job_run_type" AS ENUM ('analysis', 'rewrite', 'snapshot_fetch');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'viewer',
    "status" "user_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "status" "book_status" NOT NULL DEFAULT 'active',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "books_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "book_nodes" (
    "id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "parent_id" UUID,
    "node_type" "book_node_type" NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "entry_id" UUID,
    "order_index" INTEGER NOT NULL,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "book_nodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entries" (
    "id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "slug" VARCHAR(255),
    "status" "entry_status" NOT NULL DEFAULT 'active',
    "latest_approved_title_revision_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entry_title_revisions" (
    "id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "status" "revision_status" NOT NULL DEFAULT 'draft',
    "review_comment" TEXT,
    "created_by" UUID NOT NULL,
    "reviewed_by" UUID,
    "source_rewrite_job_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "entry_title_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paragraph_blocks" (
    "id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "block_type" "paragraph_block_type" NOT NULL DEFAULT 'paragraph',
    "status" "paragraph_block_status" NOT NULL DEFAULT 'active',
    "order_index" INTEGER NOT NULL,
    "latest_approved_version_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "paragraph_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paragraph_versions" (
    "id" UUID NOT NULL,
    "paragraph_block_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "status" "revision_status" NOT NULL DEFAULT 'draft',
    "change_type" "paragraph_change_type" NOT NULL,
    "review_comment" TEXT,
    "created_by" UUID NOT NULL,
    "reviewed_by" UUID,
    "source_rewrite_job_id" UUID,
    "previous_version_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "paragraph_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_assets" (
    "id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "asset_type" "source_asset_type" NOT NULL,
    "origin_uri" TEXT,
    "file_path" TEXT,
    "original_filename" VARCHAR(255),
    "mime_type" VARCHAR(128),
    "checksum" VARCHAR(128),
    "status" "source_asset_status" NOT NULL DEFAULT 'uploaded',
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "source_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trusted_documents" (
    "id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "source_asset_id" UUID NOT NULL,
    "document_type" "trusted_document_type" NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "content_text" TEXT,
    "status" "trusted_document_status" NOT NULL DEFAULT 'draft',
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "disabled_by" UUID,
    "disabled_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "trusted_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trusted_document_fragments" (
    "id" UUID NOT NULL,
    "trusted_document_id" UUID NOT NULL,
    "fragment_type" "fragment_type" NOT NULL DEFAULT 'text',
    "content" TEXT NOT NULL,
    "summary" TEXT,
    "locator" JSONB NOT NULL,
    "token_count" INTEGER,
    "embedding" vector(1536),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "trusted_document_fragments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidence_sets" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255),
    "explanation" TEXT,
    "confidence" DECIMAL(5,4),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidence_set_fragments" (
    "id" UUID NOT NULL,
    "evidence_set_id" UUID NOT NULL,
    "trusted_document_fragment_id" UUID NOT NULL,
    "order_index" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_set_fragments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paragraph_evidence_bindings" (
    "id" UUID NOT NULL,
    "paragraph_version_id" UUID NOT NULL,
    "evidence_set_id" UUID NOT NULL,
    "binding_type" "evidence_binding_type" NOT NULL DEFAULT 'new',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paragraph_evidence_bindings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analysis_jobs" (
    "id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "status" "job_status" NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "payload" JSONB,
    "triggered_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "analysis_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rewrite_jobs" (
    "id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "scope" JSONB,
    "status" "job_status" NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "payload" JSONB,
    "triggered_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "rewrite_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_tasks" (
    "id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "target_type" "review_target_type" NOT NULL,
    "target_id" UUID NOT NULL,
    "status" "review_task_status" NOT NULL DEFAULT 'pending',
    "decision" "review_decision",
    "comment" TEXT,
    "reviewer_id" UUID,
    "created_by" UUID NOT NULL,
    "source_rewrite_job_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(6),

    CONSTRAINT "review_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" VARCHAR(64) NOT NULL,
    "target_type" VARCHAR(32) NOT NULL,
    "target_id" UUID NOT NULL,
    "payload" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_runs" (
    "id" UUID NOT NULL,
    "job_type" "job_run_type" NOT NULL,
    "business_job_id" UUID NOT NULL,
    "queue_job_id" VARCHAR(128),
    "status" "job_status" NOT NULL,
    "message" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "job_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "books_created_by_idx" ON "books"("created_by");

-- CreateIndex
CREATE INDEX "books_status_idx" ON "books"("status");

-- CreateIndex
CREATE INDEX "book_nodes_book_id_parent_id_order_index_idx" ON "book_nodes"("book_id", "parent_id", "order_index");

-- CreateIndex
CREATE INDEX "book_nodes_entry_id_idx" ON "book_nodes"("entry_id");

-- CreateIndex
CREATE INDEX "entries_book_id_idx" ON "entries"("book_id");

-- CreateIndex
CREATE INDEX "entries_latest_approved_title_revision_id_idx" ON "entries"("latest_approved_title_revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "entries_book_id_slug_key" ON "entries"("book_id", "slug");

-- CreateIndex
CREATE INDEX "entry_title_revisions_entry_id_status_created_at_idx" ON "entry_title_revisions"("entry_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "entry_title_revisions_source_rewrite_job_id_idx" ON "entry_title_revisions"("source_rewrite_job_id");

-- CreateIndex
CREATE INDEX "paragraph_blocks_entry_id_order_index_idx" ON "paragraph_blocks"("entry_id", "order_index");

-- CreateIndex
CREATE INDEX "paragraph_blocks_latest_approved_version_id_idx" ON "paragraph_blocks"("latest_approved_version_id");

-- CreateIndex
CREATE INDEX "paragraph_versions_paragraph_block_id_status_created_at_idx" ON "paragraph_versions"("paragraph_block_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "paragraph_versions_source_rewrite_job_id_idx" ON "paragraph_versions"("source_rewrite_job_id");

-- CreateIndex
CREATE INDEX "paragraph_versions_previous_version_id_idx" ON "paragraph_versions"("previous_version_id");

-- CreateIndex
CREATE INDEX "source_assets_book_id_created_at_idx" ON "source_assets"("book_id", "created_at");

-- CreateIndex
CREATE INDEX "source_assets_checksum_idx" ON "source_assets"("checksum");

-- CreateIndex
CREATE INDEX "source_assets_asset_type_status_idx" ON "source_assets"("asset_type", "status");

-- CreateIndex
CREATE INDEX "trusted_documents_book_id_status_is_active_idx" ON "trusted_documents"("book_id", "status", "is_active");

-- CreateIndex
CREATE INDEX "trusted_documents_source_asset_id_idx" ON "trusted_documents"("source_asset_id");

-- CreateIndex
CREATE INDEX "trusted_document_fragments_trusted_document_id_idx" ON "trusted_document_fragments"("trusted_document_id");

-- CreateIndex
CREATE INDEX "trusted_document_fragments_locator_gin_idx" ON "trusted_document_fragments" USING GIN ("locator");

-- CreateIndex
CREATE INDEX "trusted_document_fragments_embedding_idx" ON "trusted_document_fragments" USING ivfflat ("embedding" vector_cosine_ops) WITH (lists = 100);

-- CreateIndex
CREATE INDEX "evidence_sets_created_at_idx" ON "evidence_sets"("created_at");

-- CreateIndex
CREATE INDEX "evidence_set_fragments_trusted_document_fragment_id_idx" ON "evidence_set_fragments"("trusted_document_fragment_id");

-- CreateIndex
CREATE UNIQUE INDEX "evidence_set_fragments_evidence_set_id_trusted_document_fra_key" ON "evidence_set_fragments"("evidence_set_id", "trusted_document_fragment_id");

-- CreateIndex
CREATE INDEX "paragraph_evidence_bindings_evidence_set_id_idx" ON "paragraph_evidence_bindings"("evidence_set_id");

-- CreateIndex
CREATE UNIQUE INDEX "paragraph_evidence_bindings_paragraph_version_id_evidence_s_key" ON "paragraph_evidence_bindings"("paragraph_version_id", "evidence_set_id");

-- CreateIndex
CREATE INDEX "analysis_jobs_book_id_status_created_at_idx" ON "analysis_jobs"("book_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "rewrite_jobs_book_id_status_created_at_idx" ON "rewrite_jobs"("book_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "review_tasks_book_id_status_created_at_idx" ON "review_tasks"("book_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "review_tasks_target_type_target_id_idx" ON "review_tasks"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "review_tasks_source_rewrite_job_id_idx" ON "review_tasks"("source_rewrite_job_id");

-- CreateIndex
CREATE INDEX "audit_logs_target_type_target_id_created_at_idx" ON "audit_logs"("target_type", "target_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "job_runs_job_type_business_job_id_idx" ON "job_runs"("job_type", "business_job_id");

-- CreateIndex
CREATE INDEX "job_runs_queue_job_id_idx" ON "job_runs"("queue_job_id");

-- AddForeignKey
ALTER TABLE "books" ADD CONSTRAINT "books_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_nodes" ADD CONSTRAINT "book_nodes_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_nodes" ADD CONSTRAINT "book_nodes_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "book_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_nodes" ADD CONSTRAINT "book_nodes_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "book_nodes" ADD CONSTRAINT "book_nodes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_latest_approved_title_revision_id_fkey" FOREIGN KEY ("latest_approved_title_revision_id") REFERENCES "entry_title_revisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_title_revisions" ADD CONSTRAINT "entry_title_revisions_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_title_revisions" ADD CONSTRAINT "entry_title_revisions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_title_revisions" ADD CONSTRAINT "entry_title_revisions_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_title_revisions" ADD CONSTRAINT "entry_title_revisions_source_rewrite_job_id_fkey" FOREIGN KEY ("source_rewrite_job_id") REFERENCES "rewrite_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paragraph_blocks" ADD CONSTRAINT "paragraph_blocks_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paragraph_blocks" ADD CONSTRAINT "paragraph_blocks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paragraph_blocks" ADD CONSTRAINT "paragraph_blocks_latest_approved_version_id_fkey" FOREIGN KEY ("latest_approved_version_id") REFERENCES "paragraph_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paragraph_versions" ADD CONSTRAINT "paragraph_versions_paragraph_block_id_fkey" FOREIGN KEY ("paragraph_block_id") REFERENCES "paragraph_blocks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paragraph_versions" ADD CONSTRAINT "paragraph_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paragraph_versions" ADD CONSTRAINT "paragraph_versions_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paragraph_versions" ADD CONSTRAINT "paragraph_versions_source_rewrite_job_id_fkey" FOREIGN KEY ("source_rewrite_job_id") REFERENCES "rewrite_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paragraph_versions" ADD CONSTRAINT "paragraph_versions_previous_version_id_fkey" FOREIGN KEY ("previous_version_id") REFERENCES "paragraph_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_assets" ADD CONSTRAINT "source_assets_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_assets" ADD CONSTRAINT "source_assets_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trusted_documents" ADD CONSTRAINT "trusted_documents_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trusted_documents" ADD CONSTRAINT "trusted_documents_source_asset_id_fkey" FOREIGN KEY ("source_asset_id") REFERENCES "source_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trusted_documents" ADD CONSTRAINT "trusted_documents_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trusted_documents" ADD CONSTRAINT "trusted_documents_disabled_by_fkey" FOREIGN KEY ("disabled_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trusted_documents" ADD CONSTRAINT "trusted_documents_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trusted_document_fragments" ADD CONSTRAINT "trusted_document_fragments_trusted_document_id_fkey" FOREIGN KEY ("trusted_document_id") REFERENCES "trusted_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_sets" ADD CONSTRAINT "evidence_sets_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_set_fragments" ADD CONSTRAINT "evidence_set_fragments_evidence_set_id_fkey" FOREIGN KEY ("evidence_set_id") REFERENCES "evidence_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence_set_fragments" ADD CONSTRAINT "evidence_set_fragments_trusted_document_fragment_id_fkey" FOREIGN KEY ("trusted_document_fragment_id") REFERENCES "trusted_document_fragments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paragraph_evidence_bindings" ADD CONSTRAINT "paragraph_evidence_bindings_paragraph_version_id_fkey" FOREIGN KEY ("paragraph_version_id") REFERENCES "paragraph_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paragraph_evidence_bindings" ADD CONSTRAINT "paragraph_evidence_bindings_evidence_set_id_fkey" FOREIGN KEY ("evidence_set_id") REFERENCES "evidence_sets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_triggered_by_fkey" FOREIGN KEY ("triggered_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rewrite_jobs" ADD CONSTRAINT "rewrite_jobs_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rewrite_jobs" ADD CONSTRAINT "rewrite_jobs_triggered_by_fkey" FOREIGN KEY ("triggered_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_tasks" ADD CONSTRAINT "review_tasks_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_tasks" ADD CONSTRAINT "review_tasks_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_tasks" ADD CONSTRAINT "review_tasks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_tasks" ADD CONSTRAINT "review_tasks_source_rewrite_job_id_fkey" FOREIGN KEY ("source_rewrite_job_id") REFERENCES "rewrite_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddConstraint
ALTER TABLE "book_nodes"
ADD CONSTRAINT "book_nodes_entry_ref_integrity_check"
CHECK (
  ("node_type" = 'entry_ref' AND "entry_id" IS NOT NULL)
  OR
  ("node_type" <> 'entry_ref' AND "entry_id" IS NULL)
);

-- AddIndex
CREATE UNIQUE INDEX "paragraph_versions_one_approved_per_block_key"
ON "paragraph_versions" ("paragraph_block_id")
WHERE "status" = 'approved';
