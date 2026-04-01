import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EmbeddingService } from '../llm/embedding.service';
import { PrismaService } from '../prisma/prisma.service';
import { SearchFragmentsDto } from './dto/search-fragments.dto';

type FragmentSearchRow = {
  fragmentId: string;
  trustedDocumentId: string;
  trustedDocumentTitle: string;
  content: string;
  locator: Prisma.JsonValue;
  similarity: number;
  relatedEntryId: string | null;
  relatedEntryTitle: string | null;
  relatedParagraphVersionId: string | null;
};

export type FragmentSearchResultItem = {
  fragmentId: string;
  trustedDocumentId: string;
  trustedDocumentTitle: string;
  content: string;
  locator: Prisma.JsonValue;
  similarity: number;
  relatedEntryId: string | null;
  relatedEntryTitle: string | null;
  relatedParagraphVersionId: string | null;
};

type RetrieveFragmentsParams = {
  query: string;
  bookId?: string;
  trustedDocumentIds?: string[];
  limit?: number;
};

@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddingService: EmbeddingService,
  ) {}

  async searchFragments(dto: SearchFragmentsDto) {
    const items = await this.retrieveFragments(dto);

    return {
      query: dto.query,
      items,
    };
  }

  async retrieveFragments(params: RetrieveFragmentsParams) {
    const embedding = await this.embeddingService.embedText(params.query);
    const vectorLiteral = `[${embedding.join(',')}]`;
    const limit = params.limit ?? 5;
    const trustedDocumentFilter =
      params.trustedDocumentIds && params.trustedDocumentIds.length > 0
        ? Prisma.sql`AND d.id IN (${Prisma.join(
            params.trustedDocumentIds.map((id) => Prisma.sql`${id}::uuid`),
          )})`
        : Prisma.empty;

    const rows = await this.prisma.$queryRaw<FragmentSearchRow[]>(Prisma.sql`
      SELECT
        f.id AS "fragmentId",
        f.trusted_document_id AS "trustedDocumentId",
        d.title AS "trustedDocumentTitle",
        f.content AS "content",
        f.locator AS "locator",
        1 - (f.embedding <=> ${vectorLiteral}::vector) AS "similarity",
        usage."relatedEntryId" AS "relatedEntryId",
        usage."relatedEntryTitle" AS "relatedEntryTitle",
        usage."relatedParagraphVersionId" AS "relatedParagraphVersionId"
      FROM "trusted_document_fragments" f
      INNER JOIN "trusted_documents" d
        ON d.id = f.trusted_document_id
      LEFT JOIN LATERAL (
        SELECT
          e.id AS "relatedEntryId",
          COALESCE(latr.title, tr.title, 'Untitled Entry') AS "relatedEntryTitle",
          pv.id AS "relatedParagraphVersionId"
        FROM "evidence_set_fragments" esf
        INNER JOIN "paragraph_evidence_bindings" peb
          ON peb.evidence_set_id = esf.evidence_set_id
        INNER JOIN "paragraph_versions" pv
          ON pv.id = peb.paragraph_version_id
        INNER JOIN "paragraph_blocks" pb
          ON pb.id = pv.paragraph_block_id
        INNER JOIN "entries" e
          ON e.id = pb.entry_id
        LEFT JOIN "entry_title_revisions" latr
          ON latr.id = e.latest_approved_title_revision_id
        LEFT JOIN LATERAL (
          SELECT etr.title
          FROM "entry_title_revisions" etr
          WHERE etr.entry_id = e.id
          ORDER BY etr.created_at DESC
          LIMIT 1
        ) tr ON true
        WHERE esf.trusted_document_fragment_id = f.id
          AND pv.status = 'approved'
        ORDER BY pv.reviewed_at DESC NULLS LAST, pv.created_at DESC
        LIMIT 1
      ) usage ON true
      WHERE d.status = 'approved'
        AND d.is_active = true
        AND f.embedding IS NOT NULL
        AND (
          ${params.bookId ?? null}::uuid IS NULL
          OR EXISTS (
            SELECT 1
            FROM "book_trusted_documents" btd
            WHERE btd.trusted_document_id = d.id
              AND btd.book_id = ${params.bookId ?? null}::uuid
          )
        )
        ${trustedDocumentFilter}
      ORDER BY f.embedding <=> ${vectorLiteral}::vector
      LIMIT ${limit}
    `);

    return rows.map((row) => ({
      fragmentId: row.fragmentId,
      trustedDocumentId: row.trustedDocumentId,
      trustedDocumentTitle: row.trustedDocumentTitle,
      content: row.content,
      locator: row.locator,
      similarity: Number(row.similarity),
      relatedEntryId: row.relatedEntryId,
      relatedEntryTitle: row.relatedEntryTitle,
      relatedParagraphVersionId: row.relatedParagraphVersionId,
    }));
  }
}
