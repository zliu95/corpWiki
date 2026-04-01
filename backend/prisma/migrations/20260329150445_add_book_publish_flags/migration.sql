-- AlterTable
ALTER TABLE "books" ADD COLUMN     "publish_as_knowledge_base" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "publish_to_reader" BOOLEAN NOT NULL DEFAULT false;
