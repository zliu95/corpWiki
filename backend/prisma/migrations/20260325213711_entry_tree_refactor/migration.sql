-- CreateEnum
CREATE TYPE "entry_type" AS ENUM ('folder', 'section', 'entry');

-- AlterTable
ALTER TABLE "entries"
ADD COLUMN "parent_entry_id" UUID,
ADD COLUMN "entry_type" "entry_type" NOT NULL DEFAULT 'entry',
ADD COLUMN "content" TEXT,
ADD COLUMN "order_index" INTEGER NOT NULL DEFAULT 0;

-- AddForeignKey
ALTER TABLE "entries"
ADD CONSTRAINT "entries_parent_entry_id_fkey"
FOREIGN KEY ("parent_entry_id") REFERENCES "entries"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- AddIndex
CREATE INDEX "entries_book_id_parent_entry_id_order_index_idx"
ON "entries"("book_id", "parent_entry_id", "order_index");

-- AddIndex
CREATE INDEX "entries_entry_type_idx"
ON "entries"("entry_type");

-- DropLegacyToc
DROP TABLE "book_nodes";

-- DropEnum
DROP TYPE "book_node_type";
