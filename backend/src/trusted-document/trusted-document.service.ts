import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ParagraphChangeType,
  JobStatus,
  ParagraphBlockStatus,
  Prisma,
  ReviewDecision,
  ReviewTargetType,
  ReviewTaskStatus,
  RevisionStatus,
  SourceAssetType,
  TrustedDocumentStatus,
  TrustedDocumentType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateTrustedDocumentDto } from './dto/create-trusted-document.dto';
import { isAbsolute, resolve } from 'node:path';

@Injectable()
export class TrustedDocumentService {
  constructor(private readonly prisma: PrismaService) {}

  async createTrustedDocumentFromSourceAsset(
    sourceAssetId: string,
    createdById: string,
    dto: CreateTrustedDocumentDto,
  ) {
    const sourceAsset = await this.prisma.sourceAsset.findUnique({
      where: { id: sourceAssetId },
    });

    if (!sourceAsset) {
      throw new NotFoundException(`Source asset ${sourceAssetId} not found`);
    }

    return this.prisma.$transaction(async (tx) => {
      const trustedDocument = await tx.trustedDocument.create({
        data: {
          sourceAssetId,
          title: dto.title,
          documentType:
            this.toTrustedDocumentType(dto.documentType) ??
            this.inferDocumentType(sourceAsset.assetType),
          status: TrustedDocumentStatus.PENDING_REVIEW,
          isActive: false,
          createdById,
        },
      });

      await tx.reviewTask.create({
        data: {
          bookId: null,
          targetType: ReviewTargetType.TRUSTED_DOCUMENT,
          targetId: trustedDocument.id,
          status: ReviewTaskStatus.PENDING,
          createdById,
        },
      });

      return trustedDocument;
    });
  }

  async listTrustedDocuments(bookId: string | null, query: PaginationQueryDto) {
    const skip = (query.page - 1) * query.pageSize;
    const where: Prisma.TrustedDocumentWhereInput = bookId
      ? {
          bookLinks: {
            some: {
              bookId,
            },
          },
        }
      : {};

    const [items, total, analysisJobs, rewriteJobs] = await this.prisma.$transaction([
      this.prisma.trustedDocument.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
        include: {
          bookLinks: true,
          _count: {
            select: {
              fragments: true,
            },
          },
        },
      }),
      this.prisma.trustedDocument.count({
        where,
      }),
      this.prisma.analysisJob.findMany({
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.rewriteJob.findMany({
        where: bookId ? { bookId } : undefined,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const stats = items.length
      ? await this.prisma.$queryRaw<
          Array<{
            trustedDocumentId: string;
            usedEntryCount: bigint;
            usedParagraphCount: bigint;
          }>
        >(Prisma.sql`
          SELECT
            d.id AS "trustedDocumentId",
            COUNT(DISTINCT e.id) AS "usedEntryCount",
            COUNT(DISTINCT pv.id) AS "usedParagraphCount"
          FROM "trusted_documents" d
          LEFT JOIN "trusted_document_fragments" f
            ON f.trusted_document_id = d.id
          LEFT JOIN "evidence_set_fragments" esf
            ON esf.trusted_document_fragment_id = f.id
          LEFT JOIN "paragraph_evidence_bindings" peb
            ON peb.evidence_set_id = esf.evidence_set_id
          LEFT JOIN "paragraph_versions" pv
            ON pv.id = peb.paragraph_version_id
          LEFT JOIN "paragraph_blocks" pb
            ON pb.id = pv.paragraph_block_id
          LEFT JOIN "entries" e
            ON e.id = pb.entry_id
          WHERE d.id IN (${Prisma.join(items.map((item) => Prisma.sql`${item.id}::uuid`))})
          GROUP BY d.id
        `)
      : [];

    const statsMap = new Map(
      stats.map((row) => [
        row.trustedDocumentId,
        {
          usedEntryCount: Number(row.usedEntryCount ?? 0),
          usedParagraphCount: Number(row.usedParagraphCount ?? 0),
        },
      ]),
    );

    const relatedEntryIds = new Set<string>();
    const documentJobMap = new Map<
      string,
      {
        latestAnalysisJobId: string | null;
        latestAnalysisJobStatus: string | null;
        latestAnalysisAt: Date | null;
        latestRewriteJobId: string | null;
        latestRewriteJobStatus: string | null;
        latestRewriteAt: Date | null;
        latestRewriteStrategyLabel: string | null;
        generatedEntryIds: Set<string>;
        touchedEntryIds: Set<string>;
        updatedEntryIds: Set<string>;
      }
    >();

    for (const item of items) {
      documentJobMap.set(item.id, {
        latestAnalysisJobId: null,
        latestAnalysisJobStatus: null,
        latestAnalysisAt: null,
        latestRewriteJobId: null,
        latestRewriteJobStatus: null,
        latestRewriteAt: null,
        latestRewriteStrategyLabel: null,
        generatedEntryIds: new Set<string>(),
        touchedEntryIds: new Set<string>(),
        updatedEntryIds: new Set<string>(),
      });
    }

    for (const job of analysisJobs) {
      const payload = (job.payload as
        | {
            trustedDocumentIds?: string[] | null;
            analyzedTrustedDocumentIds?: string[] | null;
            results?: Array<{ trustedDocumentId?: string }>;
          }
        | null) ?? null;

      const jobDocIds = new Set<string>([
        ...(payload?.trustedDocumentIds ?? []),
        ...(payload?.analyzedTrustedDocumentIds ?? []),
        ...((payload?.results ?? [])
          .map((result) => result?.trustedDocumentId)
          .filter((value): value is string => Boolean(value))),
      ]);

      for (const docId of jobDocIds) {
        const current = documentJobMap.get(docId);
        if (!current || current.latestAnalysisJobId) {
          continue;
        }

        current.latestAnalysisJobId = job.id;
        current.latestAnalysisJobStatus = job.status;
        current.latestAnalysisAt = job.finishedAt ?? job.startedAt ?? job.createdAt;
      }
    }

    for (const job of rewriteJobs) {
      const scope = (job.scope as
        | {
            trustedDocumentIds?: string[] | null;
          }
        | null) ?? null;
      const payload = (job.payload as
        | {
            trustedDocumentIds?: string[] | null;
            newEntryDrafts?: Array<{
              trustedDocumentId?: string;
              entryId?: string;
            }>;
            entryUpdates?: Array<{
              entryId?: string;
            }>;
          }
        | null) ?? null;

      const scopedDocIds = scope?.trustedDocumentIds ?? payload?.trustedDocumentIds ?? [];
      const generatedByDoc = new Map<string, string[]>();

      for (const draft of payload?.newEntryDrafts ?? []) {
        if (!draft.trustedDocumentId || !draft.entryId) {
          continue;
        }
        const list = generatedByDoc.get(draft.trustedDocumentId) ?? [];
        list.push(draft.entryId);
        generatedByDoc.set(draft.trustedDocumentId, list);
      }

      const candidateDocIds = new Set<string>([
        ...scopedDocIds,
        ...generatedByDoc.keys(),
      ]);

      for (const docId of candidateDocIds) {
        const current = documentJobMap.get(docId);
        if (!current) {
          continue;
        }

        if (!current.latestRewriteJobId) {
          current.latestRewriteJobId = job.id;
          current.latestRewriteJobStatus = job.status;
          current.latestRewriteAt = job.finishedAt ?? job.startedAt ?? job.createdAt;
          current.latestRewriteStrategyLabel = this.toRewriteStrategyLabel(
            job.scope as Prisma.JsonValue | null,
          );
        }

        for (const entryId of generatedByDoc.get(docId) ?? []) {
          current.generatedEntryIds.add(entryId);
          current.touchedEntryIds.add(entryId);
          relatedEntryIds.add(entryId);
        }

        if (scopedDocIds.length === 1 && scopedDocIds[0] === docId) {
          for (const update of payload?.entryUpdates ?? []) {
            if (!update.entryId) {
              continue;
            }
            current.updatedEntryIds.add(update.entryId);
            current.touchedEntryIds.add(update.entryId);
            relatedEntryIds.add(update.entryId);
          }
        }
      }
    }

    const relatedEntries = relatedEntryIds.size
      ? await this.prisma.entry.findMany({
          where: {
            id: { in: [...relatedEntryIds] },
          },
          include: {
            latestApprovedTitleRevision: true,
            titleRevisions: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
            paragraphBlocks: {
              where: { status: ParagraphBlockStatus.ACTIVE },
              include: {
                latestApprovedVersion: {
                  select: { id: true },
                },
                versions: {
                  where: { status: RevisionStatus.PENDING_REVIEW },
                  select: { id: true },
                },
              },
            },
          },
        })
      : [];
    const relatedEntryMap = new Map(
      relatedEntries.map((entry) => [
        entry.id,
        this.toRelatedEntrySummary(entry),
      ]),
    );
    const linkedBookIds = new Set<string>();
    for (const item of items) {
      for (const link of item.bookLinks) {
        linkedBookIds.add(link.bookId);
      }
    }
    const linkedBooks = linkedBookIds.size
      ? await this.prisma.book.findMany({
          where: {
            id: { in: [...linkedBookIds] },
          },
          select: {
            id: true,
            name: true,
          },
        })
      : [];
    const linkedBookMap = new Map(linkedBooks.map((book) => [book.id, book]));

    return {
      items: items.map((item) => {
        const itemStats = statsMap.get(item.id) ?? {
          usedEntryCount: 0,
          usedParagraphCount: 0,
        };
        const itemJobs = documentJobMap.get(item.id) ?? {
          latestAnalysisJobId: null,
          latestAnalysisJobStatus: null,
          latestAnalysisAt: null,
          latestRewriteJobId: null,
          latestRewriteJobStatus: null,
          latestRewriteAt: null,
          latestRewriteStrategyLabel: null,
          generatedEntryIds: new Set<string>(),
          touchedEntryIds: new Set<string>(),
          updatedEntryIds: new Set<string>(),
        };
        const currentGeneratedEntries = [...itemJobs.generatedEntryIds]
          .map((entryId) => relatedEntryMap.get(entryId) ?? null)
          .filter((value) => Boolean(value));
        const currentUpdatedEntries = [...itemJobs.updatedEntryIds]
          .map((entryId) => relatedEntryMap.get(entryId) ?? null)
          .filter((value) => Boolean(value));
        const currentTouchedEntries = [...itemJobs.touchedEntryIds]
          .map((entryId) => relatedEntryMap.get(entryId) ?? null)
          .filter((value) => Boolean(value));
        const fragmentCount = item._count.fragments;
        const hasNormalizedContent = Boolean(item.normalizedContent);
        const isAnalyzed = fragmentCount > 0;
        const isReadyForRewrite =
          item.status === TrustedDocumentStatus.APPROVED &&
          item.isActive &&
          hasNormalizedContent &&
          isAnalyzed;
        const pipelineStage = this.computeTrustedDocumentPipelineStage({
          status: item.status,
          isActive: item.isActive,
          hasNormalizedContent,
          fragmentCount,
          latestAnalysisJobStatus: itemJobs.latestAnalysisJobStatus,
          latestRewriteJobStatus: itemJobs.latestRewriteJobStatus,
          touchedEntryCount: currentTouchedEntries.length,
        });

        return {
          id: item.id,
          sourceAssetId: item.sourceAssetId,
          documentType: item.documentType,
          title: item.title,
          contentText: item.contentText,
          normalizedFormat: item.normalizedFormat,
          normalizedContentPreview: item.normalizedContent?.slice(0, 400) ?? null,
          hasNormalizedContent,
          normalizationVersion: item.normalizationVersion,
          fragmentCount,
          isAnalyzed,
          isReadyForRewrite,
          pipelineStage,
          status: item.status,
          isActive: item.isActive,
          approvedAt: item.approvedAt,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          linkedBookCount: item.bookLinks.length,
          linkedBooks: item.bookLinks
            .map((link) => {
              const linkedBook = linkedBookMap.get(link.bookId);
              return linkedBook
                ? {
                    id: linkedBook.id,
                    name: linkedBook.name,
                    linkedAt: link.createdAt,
                  }
                : null;
            })
            .filter(
              (
                value,
              ): value is { id: string; name: string; linkedAt: Date } => Boolean(value),
            ),
          isLinkedToBook: bookId
            ? item.bookLinks.some((link) => link.bookId === bookId)
            : undefined,
          hasBeenUsed: itemStats.usedEntryCount > 0 || itemStats.usedParagraphCount > 0,
          usedEntryCount: itemStats.usedEntryCount,
          usedParagraphCount: itemStats.usedParagraphCount,
          generatedEntryCount: currentGeneratedEntries.length,
          touchedEntryCount: currentTouchedEntries.length,
          latestAnalysisJobId: itemJobs.latestAnalysisJobId,
          latestAnalysisJobStatus: itemJobs.latestAnalysisJobStatus,
          latestAnalysisAt: itemJobs.latestAnalysisAt,
          latestRewriteJobId: itemJobs.latestRewriteJobId,
          latestRewriteJobStatus: itemJobs.latestRewriteJobStatus,
          latestRewriteAt: itemJobs.latestRewriteAt,
          latestRewriteStrategyLabel: itemJobs.latestRewriteStrategyLabel,
          generatedEntries: currentGeneratedEntries,
          updatedEntries: currentUpdatedEntries,
          relatedEntries: currentTouchedEntries,
        };
      }),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async approveTrustedDocument(id: string, approvedById: string, comment?: string) {
    await this.getTrustedDocument(id);

    return this.prisma.$transaction(async (tx) => {
      const document = await tx.trustedDocument.update({
        where: { id },
        data: {
          status: TrustedDocumentStatus.APPROVED,
          isActive: true,
          approvedById,
          approvedAt: new Date(),
        },
      });

      await tx.reviewTask.updateMany({
        where: {
          targetType: ReviewTargetType.TRUSTED_DOCUMENT,
          targetId: id,
          status: ReviewTaskStatus.PENDING,
        },
        data: {
          status: ReviewTaskStatus.APPROVED,
          decision: ReviewDecision.APPROVE,
          reviewerId: approvedById,
          reviewedAt: new Date(),
          comment,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: approvedById,
          action: 'trusted_document.approve',
          targetType: 'trusted_document',
          targetId: id,
          payload: { comment: comment ?? null },
        },
      });

      return document;
    });
  }

  async rejectTrustedDocument(id: string, actorId: string, comment?: string) {
    await this.getTrustedDocument(id);

    return this.prisma.$transaction(async (tx) => {
      const document = await tx.trustedDocument.update({
        where: { id },
        data: {
          status: TrustedDocumentStatus.DISABLED,
          isActive: false,
          disabledById: actorId,
          disabledAt: new Date(),
        },
      });

      await tx.reviewTask.updateMany({
        where: {
          targetType: ReviewTargetType.TRUSTED_DOCUMENT,
          targetId: id,
          status: ReviewTaskStatus.PENDING,
        },
        data: {
          status: ReviewTaskStatus.REJECTED,
          decision: ReviewDecision.REJECT,
          reviewerId: actorId,
          reviewedAt: new Date(),
          comment,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'trusted_document.reject',
          targetType: 'trusted_document',
          targetId: id,
          payload: { comment: comment ?? null },
        },
      });

      return document;
    });
  }

  async getTrustedDocumentDetail(id: string) {
    const document = await this.prisma.trustedDocument.findUnique({
      where: { id },
      include: {
        sourceAsset: true,
        fragments: {
          orderBy: [{ sequenceIndex: 'asc' }, { createdAt: 'asc' }],
        },
        sourceBlocks: {
          orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
        },
        artifacts: {
          orderBy: { createdAt: 'asc' },
        },
        bookLinks: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!document) {
      throw new NotFoundException(`Trusted document ${id} not found`);
    }

    const [linkedBooks, evidenceRelatedEntries, analysisJobs, rewriteJobs, usageStats] = await Promise.all([
      document.bookLinks.length
        ? this.prisma.book.findMany({
            where: {
              id: { in: document.bookLinks.map((link) => link.bookId) },
            },
            select: {
              id: true,
              name: true,
            },
          })
        : [],
      this.prisma.entry.findMany({
        where: {
          paragraphBlocks: {
            some: {
              versions: {
                some: {
                  evidenceBindings: {
                    some: {
                      evidenceSet: {
                        fragments: {
                          some: {
                            trustedDocumentFragment: {
                              trustedDocumentId: id,
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        include: {
          latestApprovedTitleRevision: true,
          titleRevisions: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
      this.prisma.analysisJob.findMany({
        where: {
          payload: {
            path: ['trustedDocumentIds'],
            array_contains: [id],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      this.prisma.rewriteJob.findMany({
        where: {
          OR: [
            {
              scope: {
                path: ['trustedDocumentIds'],
                array_contains: [id],
              },
            },
            {
              payload: {
                path: ['trustedDocumentIds'],
                array_contains: [id],
              },
            },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      this.prisma.$queryRaw<
        Array<{
          trustedDocumentId: string;
          usedEntryCount: bigint;
          usedParagraphCount: bigint;
        }>
      >(Prisma.sql`
        SELECT
          d.id AS "trustedDocumentId",
          COUNT(DISTINCT e.id) AS "usedEntryCount",
          COUNT(DISTINCT pv.id) AS "usedParagraphCount"
        FROM "trusted_documents" d
        LEFT JOIN "trusted_document_fragments" f
          ON f.trusted_document_id = d.id
        LEFT JOIN "evidence_set_fragments" esf
          ON esf.trusted_document_fragment_id = f.id
        LEFT JOIN "paragraph_evidence_bindings" peb
          ON peb.evidence_set_id = esf.evidence_set_id
        LEFT JOIN "paragraph_versions" pv
          ON pv.id = peb.paragraph_version_id
        LEFT JOIN "paragraph_blocks" pb
          ON pb.id = pv.paragraph_block_id
        LEFT JOIN "entries" e
          ON e.id = pb.entry_id
        WHERE d.id = ${id}::uuid
        GROUP BY d.id
      `),
    ]);

    const linkedBookMap = new Map(linkedBooks.map((book) => [book.id, book]));
    const generatedEntryIds = new Set<string>();
    const touchedEntryIds = new Set<string>();
    const updatedEntryIds = new Set<string>();

    for (const job of rewriteJobs) {
      const payload = (job.payload as
        | {
            newEntryDrafts?: Array<{
              trustedDocumentId?: string;
              entryId?: string;
            }>;
            entryUpdates?: Array<{
              entryId?: string;
            }>;
          }
        | null) ?? null;
      const scope = (job.scope as
        | {
            trustedDocumentIds?: string[] | null;
          }
        | null) ?? null;

      const scopedDocIds = scope?.trustedDocumentIds ?? [];
      const onlyThisDocument = scopedDocIds.length === 1 && scopedDocIds[0] === id;

      for (const draft of payload?.newEntryDrafts ?? []) {
        if (draft.trustedDocumentId === id && draft.entryId) {
          generatedEntryIds.add(draft.entryId);
          touchedEntryIds.add(draft.entryId);
        }
      }

      if (onlyThisDocument) {
        for (const update of payload?.entryUpdates ?? []) {
          if (update.entryId) {
            touchedEntryIds.add(update.entryId);
            updatedEntryIds.add(update.entryId);
          }
        }
      }
    }

    const relatedEntryIds = new Set<string>([
      ...evidenceRelatedEntries.map((entry) => entry.id),
      ...touchedEntryIds,
    ]);

    const relatedEntries = relatedEntryIds.size
      ? await this.prisma.entry.findMany({
          where: {
            id: { in: [...relatedEntryIds] },
          },
          include: {
            latestApprovedTitleRevision: true,
            titleRevisions: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
            paragraphBlocks: {
              where: { status: ParagraphBlockStatus.ACTIVE },
              include: {
                latestApprovedVersion: {
                  select: { id: true },
                },
                versions: {
                  where: { status: RevisionStatus.PENDING_REVIEW },
                  select: { id: true },
                },
              },
            },
          },
        })
      : [];

    const usage = usageStats[0] ?? {
      trustedDocumentId: id,
      usedEntryCount: BigInt(0),
      usedParagraphCount: BigInt(0),
    };
    const currentGeneratedEntries = relatedEntries.filter((entry) =>
      generatedEntryIds.has(entry.id),
    );
    const currentUpdatedEntries = relatedEntries.filter((entry) =>
      updatedEntryIds.has(entry.id),
    );
    const currentTouchedEntries = relatedEntries.filter((entry) =>
      touchedEntryIds.has(entry.id),
    );

    return {
      id: document.id,
      sourceAssetId: document.sourceAssetId,
      documentType: document.documentType,
      title: document.title,
      status: document.status,
      isActive: document.isActive,
      contentText: document.contentText,
      normalizedFormat: document.normalizedFormat,
      normalizedContent: document.normalizedContent,
      normalizedArtifacts: document.normalizedArtifactsJson,
      normalizationVersion: document.normalizationVersion,
      hasNormalizedContent: Boolean(document.normalizedContent),
      fragmentCount: document.fragments.length,
      isAnalyzed: document.fragments.length > 0,
      isReadyForRewrite:
        document.status === TrustedDocumentStatus.APPROVED &&
        document.isActive &&
        Boolean(document.normalizedContent) &&
        document.fragments.length > 0,
      pipelineStage: this.computeTrustedDocumentPipelineStage({
        status: document.status,
        isActive: document.isActive,
        hasNormalizedContent: Boolean(document.normalizedContent),
        fragmentCount: document.fragments.length,
        latestAnalysisJobStatus: analysisJobs[0]?.status ?? null,
        latestRewriteJobStatus: rewriteJobs[0]?.status ?? null,
        touchedEntryCount: currentTouchedEntries.length,
      }),
      approvedAt: document.approvedAt,
      createdAt: document.createdAt,
      updatedAt: document.updatedAt,
      usedEntryCount: Number(usage.usedEntryCount ?? 0),
      usedParagraphCount: Number(usage.usedParagraphCount ?? 0),
      generatedEntryCount: currentGeneratedEntries.length,
      touchedEntryCount: currentTouchedEntries.length,
      generatedEntries: currentGeneratedEntries.map((entry) => this.toRelatedEntrySummary(entry)),
      updatedEntries: currentUpdatedEntries.map((entry) => this.toRelatedEntrySummary(entry)),
      sourceAsset: {
        id: document.sourceAsset.id,
        assetType: document.sourceAsset.assetType,
        originUri: document.sourceAsset.originUri,
        originalFilename: document.sourceAsset.originalFilename,
        mimeType: document.sourceAsset.mimeType,
        status: document.sourceAsset.status,
        createdAt: document.sourceAsset.createdAt,
        updatedAt: document.sourceAsset.updatedAt,
      },
      linkedBooks: document.bookLinks
        .map((link) => {
          const book = linkedBookMap.get(link.bookId);
          return book
            ? {
                id: book.id,
                name: book.name,
                linkedAt: link.createdAt,
              }
            : null;
        })
        .filter((value): value is { id: string; name: string; linkedAt: Date } => Boolean(value)),
      relatedEntries: currentTouchedEntries.map((entry) => ({
        ...this.toRelatedEntrySummary(entry),
      })),
      latestAnalysisJobs: analysisJobs.map((job) => ({
        id: job.id,
        status: job.status,
        createdAt: job.createdAt,
        finishedAt: job.finishedAt,
      })),
      latestRewriteJobs: rewriteJobs.map((job) => ({
        id: job.id,
        status: job.status,
        createdAt: job.createdAt,
        finishedAt: job.finishedAt,
        strategyLabel: this.toRewriteStrategyLabel(job.scope),
      })),
      artifacts: document.artifacts.map((artifact) => ({
        id: artifact.id,
        artifactKey: artifact.artifactKey,
        artifactType: artifact.artifactType,
        uri: artifact.uri,
        description: artifact.description,
        interpretationStatus: artifact.interpretationStatus,
        interpretationText: artifact.interpretationText,
        interpretationJson: artifact.interpretationJson,
        interpretedAt: artifact.interpretedAt,
        metadata: artifact.metadataJson,
      })),
      sourceBlocks: document.sourceBlocks.map((block) => ({
        id: block.id,
        orderIndex: block.orderIndex,
        blockType: block.blockType,
        contentFormat: block.contentFormat,
        content: block.content,
        summary: block.summary,
        headingPath: block.headingPath,
        locatorRef: block.locatorRef,
        artifactRefs: block.artifactRefs,
        locator: block.locator,
        tokenCount: block.tokenCount,
        createdAt: block.createdAt,
      })),
      fragments: document.fragments.map((fragment) => ({
        id: fragment.id,
        content: fragment.content,
        summary: fragment.summary,
        headingPath: fragment.headingPath,
        locatorRef: fragment.locatorRef,
        artifactRefs: fragment.artifactRefs,
        locator: fragment.locator,
        tokenCount: fragment.tokenCount,
        createdAt: fragment.createdAt,
      })),
    };
  }

  async getTrustedDocument(id: string) {
    const document = await this.prisma.trustedDocument.findUnique({
      where: { id },
    });

    if (!document) {
      throw new NotFoundException(`Trusted document ${id} not found`);
    }

    return document;
  }

  async deleteTrustedDocument(id: string) {
    const document = await this.prisma.trustedDocument.findUnique({
      where: { id },
      include: {
        bookLinks: true,
      },
    });

    if (!document) {
      throw new NotFoundException(`Trusted document ${id} not found`);
    }

    if (document.bookLinks.length > 0) {
      throw new BadRequestException(
        'Trusted document is linked to one or more books. Remove those links first.',
      );
    }

    const usageStats = await this.prisma.$queryRaw<
      Array<{
        usedEntryCount: bigint;
        usedParagraphCount: bigint;
      }>
    >(Prisma.sql`
      SELECT
        COUNT(DISTINCT e.id) AS "usedEntryCount",
        COUNT(DISTINCT pv.id) AS "usedParagraphCount"
      FROM "trusted_document_fragments" f
      LEFT JOIN "evidence_set_fragments" esf
        ON esf.trusted_document_fragment_id = f.id
      LEFT JOIN "paragraph_evidence_bindings" peb
        ON peb.evidence_set_id = esf.evidence_set_id
      LEFT JOIN "paragraph_versions" pv
        ON pv.id = peb.paragraph_version_id
      LEFT JOIN "paragraph_blocks" pb
        ON pb.id = pv.paragraph_block_id
      LEFT JOIN "entries" e
        ON e.id = pb.entry_id
      WHERE f.trusted_document_id = ${id}::uuid
    `);

    const usage = usageStats[0] ?? {
      usedEntryCount: BigInt(0),
      usedParagraphCount: BigInt(0),
    };

    if (Number(usage.usedEntryCount) > 0 || Number(usage.usedParagraphCount) > 0) {
      throw new BadRequestException(
        'Trusted document is still referenced by generated content. Remove it from books first and clean affected entries before deleting.',
      );
    }

    const fragmentIds = (
      await this.prisma.trustedDocumentFragment.findMany({
        where: { trustedDocumentId: id },
        select: { id: true },
      })
    ).map((fragment) => fragment.id);

    await this.prisma.$transaction(async (tx) => {
      if (fragmentIds.length > 0) {
        await tx.evidenceSetFragment.deleteMany({
          where: {
            trustedDocumentFragmentId: { in: fragmentIds },
          },
        });
      }

      await tx.reviewTask.deleteMany({
        where: {
          targetType: ReviewTargetType.TRUSTED_DOCUMENT,
          targetId: id,
        },
      });

      await tx.artifactInterpretationJob.deleteMany({
        where: {
          trustedDocumentId: id,
        },
      });

      await tx.bookTrustedDocument.deleteMany({
        where: {
          trustedDocumentId: id,
        },
      });

      await tx.trustedDocument.delete({
        where: { id },
      });
    });

    return { id };
  }

  async getTrustedDocumentArtifactPath(id: string, artifactId: string) {
    const document = await this.prisma.trustedDocument.findUnique({
      where: { id },
      select: {
        normalizedArtifactsJson: true,
      },
    });

    if (!document) {
      throw new NotFoundException(`Trusted document ${id} not found`);
    }

    const artifacts = Array.isArray(document.normalizedArtifactsJson)
      ? document.normalizedArtifactsJson
      : [];
    const artifact = artifacts.find((item) => {
      if (!item || typeof item !== 'object') {
        return false;
      }
      return 'id' in item && item.id === artifactId;
    }) as { uri?: string } | undefined;

    if (!artifact?.uri) {
      throw new NotFoundException(`Artifact ${artifactId} not found for trusted document ${id}`);
    }

    return isAbsolute(artifact.uri) ? artifact.uri : resolve(process.cwd(), artifact.uri);
  }

  async linkTrustedDocumentToBook(id: string, bookId: string, linkedById: string) {
    await this.assertBookExists(bookId);
    await this.getTrustedDocument(id);

    return this.prisma.bookTrustedDocument.upsert({
      where: {
        bookId_trustedDocumentId: {
          bookId,
          trustedDocumentId: id,
        },
      },
      create: {
        bookId,
        trustedDocumentId: id,
        linkedById,
      },
      update: {
        linkedById,
      },
    });
  }

  async previewUnlinkTrustedDocumentFromBook(id: string, bookId: string) {
    await this.assertBookExists(bookId);
    await this.getTrustedDocument(id);

    const impact = await this.computeUnlinkImpact(id, bookId);
    return {
      trustedDocumentId: id,
      bookId,
      ...impact,
    };
  }

  async unlinkTrustedDocumentFromBook(id: string, bookId: string) {
    await this.assertBookExists(bookId);
    await this.getTrustedDocument(id);
    const impact = await this.computeUnlinkImpact(id, bookId);
    const fragmentIds = impact.fragmentIds;
    const entryIdsToDelete = new Set(impact.entryIdsToDelete);
    const blockIdsToDelete = new Set(impact.blockIdsToDelete);
    const blockIdsToReaudit = new Set(impact.blockIdsToReaudit);

    const affectedEvidenceSetIds = new Set<string>();

    await this.prisma.$transaction(async (tx) => {
      if (entryIdsToDelete.size > 0) {
        const entryIds = [...entryIdsToDelete];
        const entryTitleRevisionIds = (
          await tx.entryTitleRevision.findMany({
            where: { entryId: { in: entryIds } },
            select: { id: true },
          })
        ).map((revision) => revision.id);

        const paragraphBlocks = await tx.paragraphBlock.findMany({
          where: { entryId: { in: entryIds } },
          select: { id: true },
        });
        const paragraphBlockIds = paragraphBlocks.map((block) => block.id);
        const paragraphVersionIds = paragraphBlockIds.length
          ? (
              await tx.paragraphVersion.findMany({
                where: { paragraphBlockId: { in: paragraphBlockIds } },
                select: { id: true },
              })
            ).map((version) => version.id)
          : [];

        if (paragraphVersionIds.length) {
          const evidenceBindings = await tx.paragraphEvidenceBinding.findMany({
            where: { paragraphVersionId: { in: paragraphVersionIds } },
            select: { evidenceSetId: true },
          });
          for (const binding of evidenceBindings) {
            affectedEvidenceSetIds.add(binding.evidenceSetId);
          }
        }

        await tx.reviewTask.deleteMany({
          where: {
            OR: [
              entryTitleRevisionIds.length
                ? {
                    targetType: ReviewTargetType.ENTRY_TITLE_REVISION,
                    targetId: { in: entryTitleRevisionIds },
                  }
                : undefined,
              paragraphVersionIds.length
                ? {
                    targetType: ReviewTargetType.PARAGRAPH_VERSION,
                    targetId: { in: paragraphVersionIds },
                  }
                : undefined,
            ].filter(Boolean) as Prisma.ReviewTaskWhereInput[],
          },
        });

        await tx.entry.deleteMany({
          where: { id: { in: entryIds } },
        });
      }

      if (blockIdsToDelete.size > 0) {
        const paragraphBlockIds = [...blockIdsToDelete];
        const paragraphVersionIds = (
          await tx.paragraphVersion.findMany({
            where: { paragraphBlockId: { in: paragraphBlockIds } },
            select: { id: true },
          })
        ).map((version) => version.id);

        if (paragraphVersionIds.length) {
          const evidenceBindings = await tx.paragraphEvidenceBinding.findMany({
            where: { paragraphVersionId: { in: paragraphVersionIds } },
            select: { evidenceSetId: true },
          });
          for (const binding of evidenceBindings) {
            affectedEvidenceSetIds.add(binding.evidenceSetId);
          }

          await tx.reviewTask.deleteMany({
            where: {
              targetType: ReviewTargetType.PARAGRAPH_VERSION,
              targetId: { in: paragraphVersionIds },
            },
          });
        }

        await tx.paragraphBlock.deleteMany({
          where: { id: { in: paragraphBlockIds } },
        });
      }

      if (fragmentIds.length) {
        const evidenceSetsToMutate = await tx.evidenceSet.findMany({
          where: {
            fragments: {
              some: {
                trustedDocumentFragmentId: { in: fragmentIds },
              },
            },
            paragraphBindings: {
              some: {
                paragraphVersion: {
                  paragraphBlockId: { in: [...blockIdsToReaudit] },
                },
              },
            },
          },
          select: {
            id: true,
            paragraphBindings: {
              select: {
                id: true,
                paragraphVersionId: true,
                bindingType: true,
              },
            },
          },
        });

        for (const evidenceSet of evidenceSetsToMutate) {
          affectedEvidenceSetIds.add(evidenceSet.id);

          await tx.evidenceSetFragment.deleteMany({
            where: {
              evidenceSetId: evidenceSet.id,
              trustedDocumentFragmentId: { in: fragmentIds },
            },
          });

          const remainingCount = await tx.evidenceSetFragment.count({
            where: { evidenceSetId: evidenceSet.id },
          });

          if (remainingCount === 0) {
            await tx.paragraphEvidenceBinding.deleteMany({
              where: { evidenceSetId: evidenceSet.id },
            });
            await tx.evidenceSet.delete({
              where: { id: evidenceSet.id },
            });
          }
        }
      }

      for (const blockId of blockIdsToReaudit) {
        const block = await tx.paragraphBlock.findUnique({
          where: { id: blockId },
          include: {
            latestApprovedVersion: {
              include: {
                evidenceBindings: true,
              },
            },
            versions: {
              where: {
                status: RevisionStatus.PENDING_REVIEW,
              },
              select: { id: true },
            },
            entry: {
              select: { bookId: true },
            },
          },
        });

        if (!block?.latestApprovedVersion || block.versions.length > 0) {
          continue;
        }

        const remainingBindings = await tx.paragraphEvidenceBinding.findMany({
          where: {
            paragraphVersionId: block.latestApprovedVersion.id,
          },
          select: {
            evidenceSetId: true,
            bindingType: true,
          },
        });

        const pendingVersion = await tx.paragraphVersion.create({
          data: {
            paragraphBlockId: block.id,
            content: block.latestApprovedVersion.content,
            status: RevisionStatus.PENDING_REVIEW,
            changeType: ParagraphChangeType.REWRITE,
            createdById: block.latestApprovedVersion.createdById,
            previousVersionId: block.latestApprovedVersion.id,
          },
        });

        for (const binding of remainingBindings) {
          await tx.paragraphEvidenceBinding.create({
            data: {
              paragraphVersionId: pendingVersion.id,
              evidenceSetId: binding.evidenceSetId,
              bindingType: binding.bindingType,
            },
          });
        }

        await tx.reviewTask.create({
          data: {
            bookId: block.entry.bookId,
            targetType: ReviewTargetType.PARAGRAPH_VERSION,
            targetId: pendingVersion.id,
            status: ReviewTaskStatus.PENDING,
            createdById: block.latestApprovedVersion.createdById,
          },
        });
      }

      await tx.bookTrustedDocument.deleteMany({
        where: {
          bookId,
          trustedDocumentId: id,
        },
      });
    });

    if (affectedEvidenceSetIds.size) {
      await this.cleanupOrphanEvidenceSets([...affectedEvidenceSetIds]);
    }

    return {
      trustedDocumentId: id,
      bookId,
      deletedEntryCount: impact.deletedEntryCount,
      deletedBlockCount: impact.deletedBlockCount,
      reauditBlockCount: impact.reauditBlockCount,
    };
  }

  private async assertBookExists(bookId: string) {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true },
    });

    if (!book) {
      throw new NotFoundException(`Book ${bookId} not found`);
    }
  }

  private inferDocumentType(assetType: SourceAssetType): TrustedDocumentType {
    switch (assetType) {
      case SourceAssetType.PDF:
        return TrustedDocumentType.PDF;
      case SourceAssetType.DOC:
        return TrustedDocumentType.DOC;
      case SourceAssetType.DOCX:
        return TrustedDocumentType.DOCX;
      case SourceAssetType.TXT:
        return TrustedDocumentType.TXT;
      default:
        return TrustedDocumentType.TXT;
    }
  }

  private toTrustedDocumentType(value?: string): TrustedDocumentType | undefined {
    if (!value) {
      return undefined;
    }

    const values = Object.values(TrustedDocumentType);
    return values.includes(value as TrustedDocumentType)
      ? (value as TrustedDocumentType)
      : undefined;
  }

  private collectBlockSourceDocumentIds(block: {
    latestApprovedVersion?: {
      evidenceBindings: Array<{
        evidenceSet: {
          fragments: Array<{
            trustedDocumentFragment: { trustedDocumentId: string };
          }>;
        };
      }>;
    } | null;
    versions: Array<{
      evidenceBindings: Array<{
        evidenceSet: {
          fragments: Array<{
            trustedDocumentFragment: { trustedDocumentId: string };
          }>;
        };
      }>;
    }>;
  }) {
    const docIds = new Set<string>();
    const versions = [
      ...(block.latestApprovedVersion ? [block.latestApprovedVersion] : []),
      ...block.versions,
    ];

    for (const version of versions) {
      for (const binding of version.evidenceBindings) {
        for (const fragment of binding.evidenceSet.fragments) {
          docIds.add(fragment.trustedDocumentFragment.trustedDocumentId);
        }
      }
    }

    return docIds;
  }

  private async cleanupOrphanEvidenceSets(evidenceSetIds: string[]) {
    if (!evidenceSetIds.length) {
      return;
    }

    const orphanIds = (
      await this.prisma.evidenceSet.findMany({
        where: {
          id: { in: evidenceSetIds },
          paragraphBindings: { none: {} },
        },
        select: { id: true },
      })
    ).map((item) => item.id);

    if (!orphanIds.length) {
      return;
    }

    await this.prisma.evidenceSetFragment.deleteMany({
      where: { evidenceSetId: { in: orphanIds } },
    });
    await this.prisma.evidenceSet.deleteMany({
      where: { id: { in: orphanIds } },
    });
  }

  private async computeUnlinkImpact(id: string, bookId: string) {
    const fragments = await this.prisma.trustedDocumentFragment.findMany({
      where: { trustedDocumentId: id },
      select: { id: true },
    });
    const fragmentIds = fragments.map((fragment) => fragment.id);

    const bookEntries = await this.prisma.entry.findMany({
      where: { bookId },
      include: {
        latestApprovedTitleRevision: true,
        titleRevisions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        paragraphBlocks: {
          include: {
            latestApprovedVersion: {
              include: {
                evidenceBindings: {
                  include: {
                    evidenceSet: {
                      include: {
                        fragments: {
                          include: {
                            trustedDocumentFragment: {
                              select: { trustedDocumentId: true, id: true },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            versions: {
              include: {
                evidenceBindings: {
                  include: {
                    evidenceSet: {
                      include: {
                        fragments: {
                          include: {
                            trustedDocumentFragment: {
                              select: { trustedDocumentId: true, id: true },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const entryIdsToDelete = new Set<string>();
    const blockIdsToDelete = new Set<string>();
    const blockIdsToReaudit = new Set<string>();
    const blockIdsDeletedWithEntries = new Set<string>();
    const entryImpacts: Array<{
      entryId: string;
      entryTitle: string;
      deletedEntry: boolean;
      deletedBlockCount: number;
      reauditBlockCount: number;
    }> = [];

    for (const entry of bookEntries) {
      const entrySourceDocIds = new Set<string>();
      const entryTitle =
        entry.latestApprovedTitleRevision?.title ??
        entry.titleRevisions[0]?.title ??
        entry.slug ??
        'Untitled Entry';
      let deletedBlockCount = 0;
      let reauditBlockCount = 0;

      for (const block of entry.paragraphBlocks) {
        const blockSourceDocIds = this.collectBlockSourceDocumentIds(block);
        for (const docId of blockSourceDocIds) {
          entrySourceDocIds.add(docId);
        }
      }

      if (entrySourceDocIds.size === 1 && entrySourceDocIds.has(id)) {
        entryIdsToDelete.add(entry.id);
        for (const block of entry.paragraphBlocks) {
          blockIdsDeletedWithEntries.add(block.id);
        }
        deletedBlockCount = entry.paragraphBlocks.length;
        entryImpacts.push({
          entryId: entry.id,
          entryTitle,
          deletedEntry: true,
          deletedBlockCount,
          reauditBlockCount,
        });
        continue;
      }

      for (const block of entry.paragraphBlocks) {
        const blockSourceDocIds = this.collectBlockSourceDocumentIds(block);
        if (!blockSourceDocIds.has(id)) {
          continue;
        }

        if (blockSourceDocIds.size === 1) {
          blockIdsToDelete.add(block.id);
          deletedBlockCount += 1;
        } else {
          blockIdsToReaudit.add(block.id);
          reauditBlockCount += 1;
        }
      }

      if (deletedBlockCount > 0 || reauditBlockCount > 0) {
        entryImpacts.push({
          entryId: entry.id,
          entryTitle,
          deletedEntry: false,
          deletedBlockCount,
          reauditBlockCount,
        });
      }
    }

    return {
      fragmentIds,
      entryIdsToDelete: [...entryIdsToDelete],
      blockIdsToDelete: [...blockIdsToDelete],
      blockIdsToReaudit: [...blockIdsToReaudit],
      deletedEntryCount: entryIdsToDelete.size,
      deletedBlockCount: blockIdsToDelete.size + blockIdsDeletedWithEntries.size,
      reauditBlockCount: blockIdsToReaudit.size,
      entryImpacts,
    };
  }

  private computeTrustedDocumentPipelineStage(input: {
    status: TrustedDocumentStatus;
    isActive: boolean;
    hasNormalizedContent: boolean;
    fragmentCount: number;
    latestAnalysisJobStatus: string | null;
    latestRewriteJobStatus: string | null;
    touchedEntryCount: number;
  }) {
    if (input.status !== TrustedDocumentStatus.APPROVED || !input.isActive) {
      return 'pending_review';
    }

    if (!input.hasNormalizedContent) {
      return 'needs_normalization';
    }

    if (input.latestAnalysisJobStatus === JobStatus.RUNNING) {
      return 'analyzing';
    }

    if (input.latestAnalysisJobStatus === JobStatus.FAILED) {
      return 'analysis_failed';
    }

    if (input.fragmentCount === 0) {
      return 'approved_unanalyzed';
    }

    if (input.latestRewriteJobStatus === JobStatus.RUNNING) {
      return 'rewriting';
    }

    if (input.touchedEntryCount > 0) {
      return 'rewritten';
    }

    return 'ready_for_rewrite';
  }

  private toRelatedEntrySummary(
    entry: {
      id: string;
      latestApprovedTitleRevision: { title: string } | null;
      titleRevisions: Array<{ title: string }>;
      paragraphBlocks: Array<{
        latestApprovedVersion: { id: string } | null;
        versions: Array<{ id: string }>;
      }>;
    },
  ) {
    const approvedParagraphCount = entry.paragraphBlocks.filter(
      (block) => Boolean(block.latestApprovedVersion),
    ).length;
    const pendingParagraphCount = entry.paragraphBlocks.reduce(
      (total, block) => total + block.versions.length,
      0,
    );

    return {
      id: entry.id,
      title:
        entry.latestApprovedTitleRevision?.title ??
        entry.titleRevisions[0]?.title ??
        'Untitled Entry',
      approvedParagraphCount,
      pendingParagraphCount,
      hasApprovedContent: approvedParagraphCount > 0,
    };
  }

  private toRewriteStrategyLabel(scope: Prisma.JsonValue | null) {
    if (!scope || typeof scope !== 'object' || Array.isArray(scope)) {
      return null;
    }

    const strategy =
      scope.strategy && typeof scope.strategy === 'object' && !Array.isArray(scope.strategy)
        ? (scope.strategy as Record<string, unknown>)
        : null;

    const contentMode =
      strategy?.contentMode === 'source_preserving'
        ? 'source_preserving'
        : strategy?.contentMode === 'knowledge_compile'
          ? 'knowledge_compile'
          : null;
    const structureMode =
      strategy?.structureMode === 'source_headings'
        ? 'source_headings'
        : strategy?.structureMode === 'single_entry'
          ? 'single_entry'
          : strategy?.structureMode === 'ai_planned'
            ? 'ai_planned'
            : null;

    if (!contentMode || !structureMode) {
      return null;
    }

    if (contentMode === 'knowledge_compile' && structureMode === 'ai_planned') {
      return '编撰 · 智能拆分';
    }
    if (contentMode === 'knowledge_compile' && structureMode === 'source_headings') {
      return '编撰 · 按原文标题';
    }
    if (contentMode === 'source_preserving' && structureMode === 'source_headings') {
      return '原文 · 按原文标题';
    }
    if (contentMode === 'source_preserving' && structureMode === 'single_entry') {
      return '原文 · 单篇导入';
    }

    return `${contentMode} · ${structureMode}`;
  }
}
