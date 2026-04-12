import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import {
  EvidenceBindingType,
  EntryType,
  EntryStatus,
  JobStatus,
  ParagraphBlockStatus,
  ParagraphBlockType,
  ParagraphChangeType,
  Prisma,
  ReviewTargetType,
  ReviewTaskStatus,
  RevisionStatus,
  TrustedDocumentStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SearchService } from '../search/search.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import {
  CreateRewriteJobDto,
  RewriteContentMode,
  RewriteStructureMode,
} from './dto/create-rewrite-job.dto';
import {
  EntryPlanItem,
  EntryUpdateRewriteCandidate,
  NewEntryRewriteCandidate,
  PlannedEntryNodeCandidate,
  RewriteSourceBlockInput,
  RewriteStrategySnapshot,
  RewriteGenerationService,
  StructurePlanItem,
} from './rewrite-generation.service';
import { JobQueueService } from '../job-queue/job-queue.service';

type RewriteScope = {
  trustedDocumentIds?: string[] | null;
  entryIds?: string[] | null;
  includeNewEntries?: boolean | null;
  operation?: 'generate' | 'reorganize';
  strategy?: RewriteStrategySnapshot | null;
};

type TrustedDocumentWithFragments = Prisma.TrustedDocumentGetPayload<{
  include: { fragments: true; sourceBlocks: true; artifacts: true };
}>;

type RelevantFragment = TrustedDocumentWithFragments['fragments'][number] & {
  trustedDocumentTitle: string;
};

type EntryWithReviewContext = Prisma.EntryGetPayload<{
  include: {
    latestApprovedTitleRevision: true;
    paragraphBlocks: {
      include: {
        latestApprovedVersion: {
          include: {
            evidenceBindings: true;
          };
        };
      };
    };
  };
}>;

type EntryPlacementContext = {
  id: string;
  parentEntryId: string | null;
  entryType: EntryType;
  content: string | null;
  orderIndex: number;
  latestApprovedTitleRevision: { title: string } | null;
  titleRevisions: Array<{ title: string }>;
};

type PlannedTrustedDocumentDraft = {
  trustedDocumentId: string;
  plans: EntryPlanItem[];
};

type PlannedEntryNode = {
  nodeId: string;
  action: 'create' | 'update' | 'reuse';
  targetEntryId: string | null;
  title: string;
  summary: string;
  parentNodeId: string | null;
  parentEntryId: string | null;
  orderIndex: number;
  fragmentIds: string[];
  sourceBlockIds: string[];
};

type PlannedTrustedDocumentNodeSet = {
  trustedDocumentId: string;
  nodes: PlannedEntryNode[];
};

type TrustedDocumentArtifactSummary = {
  id: string;
  type: string;
  description?: string | null;
};

type CreatedContentBlock = {
  blockId: string;
  orderIndex: number;
  content: string;
  fragmentIds: string[];
};

type SourcePreservingSingleEntryBlock = {
  kind: 'content' | 'image';
  content: string;
  fragmentIds: string[];
};

type RewriteExecutionTrace = {
  planning: Array<{
    trustedDocumentId: string;
    provider: string | null;
    model: string | null;
    usedFallback: boolean;
    fallbackReason: string | null;
    plannedEntryCount: number;
  }>;
  drafting: Array<{
    trustedDocumentId: string;
    plannedTitle: string | null;
    entryId?: string;
    entryTitle?: string;
    provider: string | null;
    model: string | null;
    usedFallback: boolean;
    fallbackReason: string | null;
    paragraphCount: number;
    kind: 'new_entry' | 'entry_update' | 'entry_reuse';
  }>;
  imageDrafting: Array<{
    trustedDocumentId: string;
    entryId: string;
    entryTitle: string;
    imageBlockCount: number;
  }>;
};

type RewriteDebugLogEntry = {
  at: string;
  stage: string;
  message: string;
  data?: Record<string, unknown>;
};

@Injectable()
export class RewriteJobService {
  private readonly logger = new Logger(RewriteJobService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly searchService: SearchService,
    private readonly rewriteGenerationService: RewriteGenerationService,
    private readonly jobQueueService: JobQueueService,
  ) {}

  async createRewriteJob(
    bookId: string,
    triggeredById: string,
    dto: CreateRewriteJobDto,
  ) {
    const book = await this.prisma.book.findUnique({ where: { id: bookId } });

    if (!book) {
      throw new NotFoundException(`Book ${bookId} not found`);
    }

    const job = await this.prisma.rewriteJob.create({
      data: {
        bookId,
        triggeredById,
        status: JobStatus.PENDING,
        scope: {
          trustedDocumentIds: dto.trustedDocumentIds ?? null,
          entryIds: dto.entryIds ?? null,
          includeNewEntries: dto.includeNewEntries ?? true,
          operation: 'generate',
          strategy: {
            contentMode: dto.contentMode ?? 'knowledge_compile',
            structureMode: dto.structureMode ?? 'ai_planned',
          },
        },
      },
    });

    await this.enqueueRewriteJob(job.id);
    return job;
  }

  async getRewriteJob(id: string) {
    const job = await this.prisma.rewriteJob.findUnique({
      where: { id },
    });

    if (!job) {
      throw new NotFoundException(`Rewrite job ${id} not found`);
    }

    return job;
  }

  async listRewriteJobs(bookId: string, query: PaginationQueryDto) {
    const skip = (query.page - 1) * query.pageSize;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.rewriteJob.findMany({
        where: { bookId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
      this.prisma.rewriteJob.count({
        where: { bookId },
      }),
    ]);

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async listAllRewriteJobs(query: PaginationQueryDto) {
    const skip = (query.page - 1) * query.pageSize;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.rewriteJob.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
        include: {
          book: {
            select: { id: true, name: true },
          },
        },
      }),
      this.prisma.rewriteJob.count(),
    ]);

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async enqueueRewriteJob(id: string) {
    const job = await this.getRewriteJob(id);

    await this.prisma.rewriteJob.update({
      where: { id: job.id },
      data: {
        status: JobStatus.PENDING,
        error: null,
        startedAt: null,
        finishedAt: null,
      },
    });

    await this.jobQueueService.enqueueRewriteJob(job.id);
    return this.getRewriteJob(job.id);
  }

  async reorganizeBookStructure(bookId: string, triggeredById: string) {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true },
    });

    if (!book) {
      throw new NotFoundException(`Book ${bookId} not found`);
    }

    const job = await this.prisma.rewriteJob.create({
      data: {
        bookId,
        triggeredById,
        status: JobStatus.PENDING,
        scope: {
          operation: 'reorganize',
        },
      },
    });

    await this.jobQueueService.enqueueRewriteStructureJob(job.id);
    return job;
  }

  async regenerateBookEntries(bookId: string, triggeredById: string) {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true, name: true },
    });

    if (!book) {
      throw new NotFoundException(`Book ${bookId} not found`);
    }

    const linkedTrustedDocuments = await this.prisma.bookTrustedDocument.findMany({
      where: { bookId },
      select: {
        trustedDocumentId: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    await this.clearAllParagraphBlocksForBook(bookId);

    const jobs = [];
    for (const link of linkedTrustedDocuments) {
      const job = await this.createRewriteJob(bookId, triggeredById, {
        trustedDocumentIds: [link.trustedDocumentId],
        includeNewEntries: true,
      });
      jobs.push(job);
    }

    return {
      bookId,
      clearedParagraphBlocks: true,
      queuedJobs: jobs.map((job) => job.id),
      trustedDocumentCount: linkedTrustedDocuments.length,
    };
  }

  async runRewriteStructureStage(id: string) {
    const job = await this.getRewriteJob(id);

    await this.prisma.rewriteJob.update({
      where: { id: job.id },
      data: {
        status: JobStatus.RUNNING,
        startedAt: job.startedAt ?? new Date(),
        finishedAt: null,
        error: null,
        payload: this.mergeJobPayload(job.payload, { phase: 'reorganizing_structure' }),
      },
    });

    try {
      const result = await this.runBookStructureReorganization(job.bookId, job.triggeredById);
      return this.prisma.rewriteJob.update({
        where: { id: job.id },
        data: {
          status: JobStatus.COMPLETED,
          finishedAt: new Date(),
          payload: this.mergeJobPayload(job.payload, {
            phase: 'completed',
            operation: 'reorganize',
            structureResult: result,
          }),
        },
      });
    } catch (error) {
      return this.prisma.rewriteJob.update({
        where: { id: job.id },
        data: {
          status: JobStatus.FAILED,
          finishedAt: new Date(),
          error: error instanceof Error ? error.message : 'Unknown structure rewrite error',
          payload: this.mergeJobPayload(job.payload, {
            phase: 'failed',
            operation: 'reorganize',
          }),
        },
      });
    }
  }

  private async runBookStructureReorganization(bookId: string, triggeredById: string) {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true, name: true },
    });

    if (!book) {
      throw new NotFoundException(`Book ${bookId} not found`);
    }

    const entries = await this.prisma.entry.findMany({
      where: { bookId },
      include: {
        latestApprovedTitleRevision: true,
        titleRevisions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        paragraphBlocks: {
          where: { status: ParagraphBlockStatus.ACTIVE },
          select: {
            id: true,
            latestApprovedVersionId: true,
          },
        },
        childEntries: {
          select: { id: true },
        },
      },
      orderBy: [
        { parentEntryId: 'asc' },
        { orderIndex: 'asc' },
      ],
    });

    const structurePlanResult = await this.rewriteGenerationService.generateStructurePlan({
      bookName: book.name,
      entries: entries.map((entry) => ({
        entryId: entry.id,
        title:
          entry.latestApprovedTitleRevision?.title ??
          entry.titleRevisions[0]?.title ??
          'Untitled Entry',
        summary: entry.content,
        parentEntryId: entry.parentEntryId,
        entryType: entry.entryType,
        orderIndex: entry.orderIndex,
        paragraphCount: entry.paragraphBlocks.filter((block) => block.latestApprovedVersionId).length,
        childCount: entry.childEntries.length,
      })),
    });

    const planMap = new Map(
      structurePlanResult.entries.map((item) => [item.entryId, item]),
    );

    await this.prisma.$transaction(async (tx) => {
      for (const entry of entries) {
        const plan = planMap.get(entry.id);
        if (!plan) continue;

        const currentTitle =
          entry.latestApprovedTitleRevision?.title ??
          entry.titleRevisions[0]?.title ??
          'Untitled Entry';

        await tx.entry.update({
          where: { id: entry.id },
          data: {
            parentEntryId: plan.parentEntryId,
            orderIndex: plan.orderIndex,
          },
        });

        if (plan.title.trim() && plan.title.trim() !== currentTitle) {
          const revision = await tx.entryTitleRevision.create({
            data: {
              entryId: entry.id,
              title: plan.title.trim(),
              status: RevisionStatus.APPROVED,
              createdById: triggeredById,
              reviewedById: triggeredById,
              reviewedAt: new Date(),
            },
          });

          await tx.entry.update({
            where: { id: entry.id },
            data: {
              latestApprovedTitleRevisionId: revision.id,
            },
          });
        }
      }
    });

    return {
      bookId,
      updatedEntryCount: structurePlanResult.entries.length,
      provider: structurePlanResult.meta.provider,
      model: structurePlanResult.meta.model,
      usedFallback: structurePlanResult.meta.usedFallback,
      fallbackReason: structurePlanResult.meta.fallbackReason,
      entries: structurePlanResult.entries,
    };
  }

  async runRewriteJob(id: string) {
    await this.runRewritePlanningStageInternal(id, false, false);
    return this.runRewriteDraftingStageInternal(id, false);
  }

  async runRewriteJobDev(id: string) {
    await this.runRewritePlanningStageInternal(id, true, false);
    return this.runRewriteDraftingStageInternal(id, true);
  }

  async runRewritePlanningStage(id: string) {
    return this.runRewritePlanningStageInternal(id, false, true);
  }

  async runRewriteDraftingStage(id: string) {
    return this.runRewriteDraftingStageInternal(id, false);
  }

  private async runRewritePlanningStageInternal(
    id: string,
    forceFallback: boolean,
    enqueueDrafting: boolean,
  ) {
    const job = await this.getRewriteJob(id);
    const scope = (job.scope as RewriteScope | null) ?? { includeNewEntries: true };
    const debugLog = this.getDebugLog(job.payload);

    if (scope.operation === 'reorganize') {
      throw new NotFoundException('Reorganize jobs must use the structure queue');
    }

    this.pushDebugLog(debugLog, 'planning', 'Starting rewrite planning stage', {
      jobId: job.id,
      bookId: job.bookId,
      forceFallback,
      enqueueDrafting,
    });

    await this.prisma.rewriteJob.update({
      where: { id: job.id },
      data: {
        status: JobStatus.RUNNING,
        startedAt: job.startedAt ?? new Date(),
        error: null,
        payload: this.mergeJobPayload(job.payload, { phase: 'planning', debugLog }),
      },
    });

    try {
      const book = await this.prisma.book.findUnique({
        where: { id: job.bookId },
        select: { id: true, name: true },
      });

      if (!book) {
        throw new NotFoundException(`Book ${job.bookId} not found`);
      }

      const trustedDocuments = await this.loadTrustedDocuments(job.bookId, scope);
      const existingEntries = await this.loadExistingEntryContext(job.bookId);
      const strategy = this.getRewriteStrategy(scope);
      this.pushDebugLog(debugLog, 'planning', 'Loaded rewrite planning context', {
        trustedDocumentCount: trustedDocuments.length,
        existingEntryCount: existingEntries.length,
        contentMode: strategy.contentMode,
        structureMode: strategy.structureMode,
      });
      const knownTitles = existingEntries
        .map(
          (entry) =>
            entry.latestApprovedTitleRevision?.title ??
            entry.titleRevisions[0]?.title ??
            null,
        )
        .filter((value): value is string => Boolean(value));

      const executionTrace = this.getExecutionTrace(job.payload);
      const plannedEntryDrafts: PlannedTrustedDocumentDraft[] = [];
      const plannedEntryNodes: PlannedTrustedDocumentNodeSet[] = [];

      if (scope.includeNewEntries !== false) {
        for (const trustedDocument of trustedDocuments) {
          if (!trustedDocument.fragments.length) {
            this.pushDebugLog(debugLog, 'planning', 'Skipping trusted document without fragments', {
              trustedDocumentId: trustedDocument.id,
              trustedDocumentTitle: trustedDocument.title,
            });
            continue;
          }

          this.pushDebugLog(debugLog, 'planning', 'Planning trusted document', {
            trustedDocumentId: trustedDocument.id,
            trustedDocumentTitle: trustedDocument.title,
            fragmentCount: trustedDocument.fragments.length,
            artifactCount: trustedDocument.artifacts.length,
          });

          const plannerFragments = trustedDocument.fragments.map((fragment) => ({
            id: fragment.id,
            content: fragment.content,
            summary: fragment.summary,
            locator: fragment.locator,
            headingPath: this.toStringArray(fragment.headingPath),
            artifactRefs: this.toStringArray(fragment.artifactRefs),
          }));

          const planResult = forceFallback
            ? {
                entries: this.buildEntryPlanForStrategy(
                  trustedDocument,
                  plannerFragments,
                  strategy,
                ),
                meta: {
                  provider: null,
                  model: null,
                  usedFallback: true,
                  fallbackReason: 'Forced dev fallback',
                },
              }
            : await this.planTrustedDocumentEntries({
                bookName: book.name,
                trustedDocument,
                fragments: plannerFragments,
                existingEntryTitles: knownTitles,
                strategy,
              });

          executionTrace.planning.push({
            trustedDocumentId: trustedDocument.id,
            provider: planResult.meta.provider,
            model: planResult.meta.model,
            usedFallback: planResult.meta.usedFallback,
            fallbackReason: planResult.meta.fallbackReason,
            plannedEntryCount: planResult.entries.length,
          });

          plannedEntryDrafts.push({
            trustedDocumentId: trustedDocument.id,
            plans: planResult.entries,
          });
          const plannedNodesResult =
            strategy.contentMode === 'knowledge_compile' &&
            strategy.structureMode === 'ai_planned'
              ? await this.buildKnowledgeCompilePlannedNodesWithAi({
                  bookName: book.name,
                  trustedDocument,
                  plans: planResult.entries,
                  existingEntries,
                })
              : {
                  nodes: this.buildPlannedEntryNodes({
                    trustedDocument,
                    plans: planResult.entries,
                    strategy,
                    existingEntries,
                  }),
                  meta: {
                    provider: null,
                    model: null,
                    usedFallback: false,
                    fallbackReason: null,
                  },
                };

          plannedEntryNodes.push({
            trustedDocumentId: trustedDocument.id,
            nodes: plannedNodesResult.nodes,
          });
          this.pushDebugLog(debugLog, 'planning', 'Planned trusted document entries', {
            trustedDocumentId: trustedDocument.id,
            plannedEntryCount: planResult.entries.length,
            provider: planResult.meta.provider ?? null,
            model: planResult.meta.model ?? null,
            usedFallback: planResult.meta.usedFallback,
            fallbackReason: planResult.meta.fallbackReason ?? null,
            plannedNodeCount: plannedNodesResult.nodes.length,
            nodeProvider: plannedNodesResult.meta.provider ?? null,
            nodeModel: plannedNodesResult.meta.model ?? null,
            nodeUsedFallback: plannedNodesResult.meta.usedFallback,
            nodeFallbackReason: plannedNodesResult.meta.fallbackReason ?? null,
          });
        }
      }

      const updatedJob = await this.prisma.rewriteJob.update({
        where: { id: job.id },
        data: {
          status: enqueueDrafting ? JobStatus.RUNNING : JobStatus.PENDING,
          payload: this.mergeJobPayload(job.payload, {
            mode: forceFallback ? 'dev_fallback' : 'llm',
            trustedDocumentIds: trustedDocuments.map((item) => item.id),
            plannedEntryDrafts,
            plannedEntryNodes,
            strategy,
            phase: enqueueDrafting ? 'drafting_queued' : 'planned',
            executionTrace,
            debugLog,
          }),
        },
      });

      if (enqueueDrafting) {
        await this.jobQueueService.enqueueRewriteDraftingJob(job.id);
      }

      return updatedJob;
    } catch (error) {
      this.pushDebugLog(debugLog, 'planning', 'Rewrite planning failed', {
        error: error instanceof Error ? error.message : 'Unknown rewrite error',
      });
      return this.prisma.rewriteJob.update({
        where: { id: job.id },
        data: {
          status: JobStatus.FAILED,
          finishedAt: new Date(),
          error: error instanceof Error ? error.message : 'Unknown rewrite error',
          payload: this.mergeJobPayload(job.payload, {
            phase: 'failed',
            debugLog,
          }),
        },
      });
    }
  }

  private async runRewriteDraftingStageInternal(id: string, forceFallback: boolean) {
    const job = await this.getRewriteJob(id);
    const scope = (job.scope as RewriteScope | null) ?? { includeNewEntries: true };
    const debugLog = this.getDebugLog(job.payload);

    if (scope.operation === 'reorganize') {
      throw new NotFoundException('Reorganize jobs must use the structure queue');
    }

    this.pushDebugLog(debugLog, 'drafting', 'Starting rewrite drafting stage', {
      jobId: job.id,
      bookId: job.bookId,
      forceFallback,
    });

    await this.prisma.rewriteJob.update({
      where: { id: job.id },
      data: {
        status: JobStatus.RUNNING,
        startedAt: job.startedAt ?? new Date(),
        finishedAt: null,
        error: null,
        payload: this.mergeJobPayload(job.payload, { phase: 'drafting', debugLog }),
      },
    });

    try {
      const book = await this.prisma.book.findUnique({
        where: { id: job.bookId },
        select: { id: true, name: true },
      });

      if (!book) {
        throw new NotFoundException(`Book ${job.bookId} not found`);
      }

      const trustedDocuments = await this.loadTrustedDocuments(job.bookId, scope);
      const targetEntries = await this.loadTargetEntries(job.bookId, scope);
      const existingEntries = await this.loadExistingEntryContext(job.bookId);
      const strategy = this.getRewriteStrategy(scope);
      this.pushDebugLog(debugLog, 'drafting', 'Loaded rewrite drafting context', {
        trustedDocumentCount: trustedDocuments.length,
        targetEntryCount: targetEntries.length,
        existingEntryCount: existingEntries.length,
        contentMode: strategy.contentMode,
        structureMode: strategy.structureMode,
      });
      const knownTitles = existingEntries
        .map(
          (entry) =>
            entry.latestApprovedTitleRevision?.title ??
            entry.titleRevisions[0]?.title ??
            null,
        )
        .filter((value): value is string => Boolean(value));

      const executionTrace = this.getExecutionTrace(job.payload);
      const createdEntries: string[] = [];
      const createdTitleRevisionIds: string[] = [];
      const createdParagraphVersionIds: string[] = [];
      const entryUpdates: Array<{
        entryId: string;
        query: string;
        fragmentIds: string[];
        paragraphVersionIds: string[];
      }> = [];
      const reusedEntries: Array<{
        trustedDocumentId: string;
        query: string;
        planTitle: string;
        fragmentIds: string[];
        sourceBlockIds: string[];
        targetEntryId: string;
      }> = [];
      const newEntryDrafts: Array<{
        trustedDocumentId: string;
        query: string;
        planTitle: string;
        fragmentIds: string[];
        entryId: string;
        parentEntryId: string | null;
        entryType: EntryType;
        orderIndex: number;
        titleRevisionId: string;
        paragraphVersionIds: string[];
      }> = [];

      for (const entry of targetEntries) {
        const { query, fragments: relevantFragments } =
          forceFallback || !trustedDocuments.length
            ? {
                query: this.buildEntryRewriteQuery(entry),
                fragments: this.selectRelevantFragmentsForEntryFallback(entry, trustedDocuments),
              }
            : await this.selectRelevantFragmentsForEntry(entry, trustedDocuments);

        if (!relevantFragments.length) {
          continue;
        }

        const updateResult = forceFallback
          ? {
              candidate: this.buildDevEntryUpdateCandidate(entry, relevantFragments),
              meta: {
                provider: null,
                model: null,
                usedFallback: true,
                fallbackReason: 'Forced dev fallback',
              },
            }
          : await this.rewriteGenerationService.generateEntryUpdateCandidate({
              bookName: book.name,
              entryTitle: this.getEntryTitle(entry),
              artifacts: this.getTrustedDocumentArtifactsFromRelevantFragments(
                trustedDocuments,
                relevantFragments.map((fragment) => fragment.id),
              ),
              currentParagraphs: entry.paragraphBlocks
                .filter((block) => block.latestApprovedVersion)
                .map((block) => ({
                  blockId: block.id,
                  orderIndex: block.orderIndex,
                  content: block.latestApprovedVersion!.content,
                })),
              fragments: relevantFragments.map((fragment) => ({
                id: fragment.id,
                content: fragment.content,
                summary: fragment.summary,
                locator: fragment.locator,
                headingPath: this.toStringArray(fragment.headingPath),
                artifactRefs: this.toStringArray(fragment.artifactRefs),
              })),
            });

        const paragraphVersionIds = await this.applyEntryUpdateCandidate({
          jobId: job.id,
          jobBookId: job.bookId,
          triggeredById: job.triggeredById,
          entry,
          candidate: updateResult.candidate,
          trustedDocuments,
        });

        createdParagraphVersionIds.push(...paragraphVersionIds);
        executionTrace.drafting.push({
          trustedDocumentId: relevantFragments[0]?.trustedDocumentId ?? '',
          plannedTitle: this.getEntryTitle(entry),
          entryId: entry.id,
          entryTitle: this.getEntryTitle(entry),
          provider: updateResult.meta.provider,
          model: updateResult.meta.model,
          usedFallback: updateResult.meta.usedFallback,
          fallbackReason: updateResult.meta.fallbackReason,
          paragraphCount: updateResult.candidate.paragraphs.length,
          kind: 'entry_update',
        });
        entryUpdates.push({
          entryId: entry.id,
          query,
          fragmentIds: relevantFragments.map((fragment) => fragment.id),
          paragraphVersionIds,
        });
      }

      const storedPlans = this.getPlannedEntryDrafts(job.payload);
      const storedNodes = this.getPlannedEntryNodes(job.payload);
      const plannedByDocumentId = new Map(
        storedPlans.map((item) => [item.trustedDocumentId, item.plans]),
      );
      const plannedNodesByDocumentId = new Map(
        storedNodes.map((item) => [item.trustedDocumentId, item.nodes]),
      );
      const plannedTouchedEntryIds = [...new Set(
        storedNodes.flatMap((item) =>
          item.nodes
            .filter(
              (node) =>
                (node.action === 'update' || node.action === 'reuse') && node.targetEntryId,
            )
            .map((node) => node.targetEntryId as string),
        ),
      )];
      const plannedUpdateEntries = await this.loadEntriesByIds(
        job.bookId,
        plannedTouchedEntryIds,
      );
      const plannedUpdateEntryMap = new Map(
        plannedUpdateEntries.map((entry) => [entry.id, entry] as const),
      );
      this.pushDebugLog(debugLog, 'drafting', 'Loaded planned entry drafts', {
        plannedDocumentCount: storedPlans.length,
        plannedNodeDocumentCount: storedNodes.length,
        plannedUpdateEntryCount: plannedUpdateEntries.length,
      });

      if (scope.includeNewEntries !== false) {
        for (const trustedDocument of trustedDocuments) {
          const plannedNodes = plannedNodesByDocumentId.get(trustedDocument.id) ?? [];
          const entryPlan =
            plannedNodes.length > 0
              ? plannedNodes.map((node) => this.toEntryPlanItem(node))
              : plannedByDocumentId.get(trustedDocument.id) ??
                this.buildEntryPlanFallback(trustedDocument);
          this.pushDebugLog(debugLog, 'drafting', 'Drafting trusted document', {
            trustedDocumentId: trustedDocument.id,
            trustedDocumentTitle: trustedDocument.title,
            plannedEntryCount: entryPlan.length,
          });
          const usedImageArtifactIds = new Set<string>();
          const createdEntryIdsByNodeId = new Map<string, string>();
          const fragmentMap = new Map(
            trustedDocument.fragments.map((fragment) => [
              fragment.id,
              {
                ...fragment,
                trustedDocumentTitle: trustedDocument.title,
              } as RelevantFragment,
            ]),
          );

          for (const planItem of entryPlan) {
            const plannedNode =
              plannedNodes.find((node) => node.title === planItem.title) ?? null;
            const selectedFragments = planItem.fragmentIds
              .map((fragmentId) => fragmentMap.get(fragmentId) ?? null)
              .filter((fragment): fragment is RelevantFragment => Boolean(fragment))
              .slice(0, 12);
            const selectedSourceBlocks = this.selectSourceBlocksForPlannedNode(
              trustedDocument,
              plannedNode,
              selectedFragments.map((fragment) => fragment.id),
            );

            if (!selectedFragments.length) {
              continue;
            }

            const query = this.buildPlannedEntryRewriteQuery(trustedDocument.title, planItem);
            if (plannedNode?.action === 'reuse' && plannedNode.targetEntryId) {
              const reusedEntry = plannedUpdateEntryMap.get(plannedNode.targetEntryId) ?? null;
              if (reusedEntry) {
                executionTrace.drafting.push({
                  trustedDocumentId: trustedDocument.id,
                  plannedTitle: planItem.title,
                  entryId: reusedEntry.id,
                  entryTitle: this.getEntryTitle(reusedEntry),
                  provider: null,
                  model: 'planned_reuse',
                  usedFallback: false,
                  fallbackReason: null,
                  paragraphCount: 0,
                  kind: 'entry_reuse',
                });
                reusedEntries.push({
                  trustedDocumentId: trustedDocument.id,
                  query,
                  planTitle: planItem.title,
                  fragmentIds: selectedFragments.map((fragment) => fragment.id),
                  sourceBlockIds: plannedNode.sourceBlockIds,
                  targetEntryId: reusedEntry.id,
                });
                this.pushDebugLog(debugLog, 'drafting', 'Reused existing entry from planned node', {
                  trustedDocumentId: trustedDocument.id,
                  targetEntryId: reusedEntry.id,
                  entryTitle: this.getEntryTitle(reusedEntry),
                });
                continue;
              }
            }

            if (plannedNode?.action === 'update' && plannedNode.targetEntryId) {
              const targetEntry = plannedUpdateEntryMap.get(plannedNode.targetEntryId) ?? null;
              if (targetEntry) {
                const updateResult = forceFallback
                  ? {
                      candidate: this.buildDevEntryUpdateCandidate(targetEntry, selectedFragments),
                      meta: {
                        provider: null,
                        model: null,
                        usedFallback: true,
                        fallbackReason: 'Forced dev fallback',
                      },
                    }
                  : await this.rewriteGenerationService.generateEntryUpdateCandidate({
                      bookName: book.name,
                      entryTitle: this.getEntryTitle(targetEntry),
                      artifacts: this.getTrustedDocumentArtifactsFromRelevantFragments(
                        trustedDocuments,
                        selectedFragments.map((fragment) => fragment.id),
                      ),
                      currentParagraphs: targetEntry.paragraphBlocks
                        .filter((block) => block.latestApprovedVersion)
                        .map((block) => ({
                          blockId: block.id,
                          orderIndex: block.orderIndex,
                          content: block.latestApprovedVersion!.content,
                        })),
                      fragments: selectedFragments.map((fragment) => ({
                        id: fragment.id,
                        content: fragment.content,
                        summary: fragment.summary,
                        locator: fragment.locator,
                        headingPath: this.toStringArray(fragment.headingPath),
                        artifactRefs: this.toStringArray(fragment.artifactRefs),
                      })),
                    });

                const paragraphVersionIds = await this.applyEntryUpdateCandidate({
                  jobId: job.id,
                  jobBookId: job.bookId,
                  triggeredById: job.triggeredById,
                  entry: targetEntry,
                  candidate: updateResult.candidate,
                  trustedDocuments,
                });

                createdParagraphVersionIds.push(...paragraphVersionIds);
                executionTrace.drafting.push({
                  trustedDocumentId: trustedDocument.id,
                  plannedTitle: planItem.title,
                  entryId: targetEntry.id,
                  entryTitle: this.getEntryTitle(targetEntry),
                  provider: updateResult.meta.provider,
                  model: updateResult.meta.model,
                  usedFallback: updateResult.meta.usedFallback,
                  fallbackReason: updateResult.meta.fallbackReason,
                  paragraphCount: updateResult.candidate.paragraphs.length,
                  kind: 'entry_update',
                });
                entryUpdates.push({
                  entryId: targetEntry.id,
                  query,
                  fragmentIds: selectedFragments.map((fragment) => fragment.id),
                  paragraphVersionIds,
                });
                this.pushDebugLog(debugLog, 'drafting', 'Updated existing entry from planned node', {
                  trustedDocumentId: trustedDocument.id,
                  targetEntryId: targetEntry.id,
                  entryTitle: this.getEntryTitle(targetEntry),
                  paragraphVersionCount: paragraphVersionIds.length,
                  provider: updateResult.meta.provider ?? null,
                  model: updateResult.meta.model ?? null,
                  usedFallback: updateResult.meta.usedFallback,
                  fallbackReason: updateResult.meta.fallbackReason ?? null,
                });
                continue;
              }
            }

            const newEntryResult = forceFallback
              ? {
                  candidate:
                    strategy.contentMode === 'source_preserving'
                      ? this.buildSourcePreservingNewEntryCandidate(trustedDocument, planItem)
                      : this.buildDevNewEntryCandidate(trustedDocument, planItem),
                  meta: {
                    provider: null,
                    model: null,
                    usedFallback: true,
                    fallbackReason: 'Forced dev fallback',
                  },
                }
              : await this.generateNewEntryForStrategy({
                  bookName: book.name,
                  trustedDocument,
                  selectedFragments,
                  selectedSourceBlocks,
                  planItem,
                  knownTitles,
                  strategy,
                });

            const result = await this.applyNewEntryCandidate({
              jobId: job.id,
              bookId: job.bookId,
              triggeredById: job.triggeredById,
              trustedDocument,
              candidate: newEntryResult.candidate,
              existingEntries,
              usedImageArtifactIds,
              strategy,
              plannedNode,
              createdEntryIdsByNodeId,
            });

            createdEntries.push(result.entryId);
            createdTitleRevisionIds.push(result.titleRevisionId);
            createdParagraphVersionIds.push(...result.paragraphVersionIds, ...result.imageParagraphVersionIds);
            knownTitles.push(newEntryResult.candidate.title);
            existingEntries.push({
              id: result.entryId,
              parentEntryId: result.parentEntryId,
              entryType: result.entryType,
              content: newEntryResult.candidate.summary,
              orderIndex: result.orderIndex,
              latestApprovedTitleRevision: { title: newEntryResult.candidate.title },
              titleRevisions: [{ title: newEntryResult.candidate.title }],
            });
            executionTrace.drafting.push({
              trustedDocumentId: trustedDocument.id,
              plannedTitle: planItem.title,
              entryId: result.entryId,
              entryTitle: newEntryResult.candidate.title,
              provider: newEntryResult.meta.provider,
              model: newEntryResult.meta.model,
              usedFallback: newEntryResult.meta.usedFallback,
              fallbackReason: newEntryResult.meta.fallbackReason,
              paragraphCount: newEntryResult.candidate.paragraphs.length,
              kind: 'new_entry',
            });
            executionTrace.imageDrafting.push({
              trustedDocumentId: trustedDocument.id,
              entryId: result.entryId,
              entryTitle: newEntryResult.candidate.title,
              imageBlockCount: result.imageParagraphVersionIds.length,
            });
            newEntryDrafts.push({
              trustedDocumentId: trustedDocument.id,
              query,
              planTitle: planItem.title,
              fragmentIds: selectedFragments.map((fragment) => fragment.id),
              entryId: result.entryId,
              parentEntryId: result.parentEntryId,
              entryType: result.entryType,
              orderIndex: result.orderIndex,
              titleRevisionId: result.titleRevisionId,
              paragraphVersionIds: [...result.paragraphVersionIds, ...result.imageParagraphVersionIds],
            });
            if (plannedNode) {
              createdEntryIdsByNodeId.set(plannedNode.nodeId, result.entryId);
            }
            this.pushDebugLog(debugLog, 'drafting', 'Created entry draft', {
              trustedDocumentId: trustedDocument.id,
              entryId: result.entryId,
              entryTitle: newEntryResult.candidate.title,
              paragraphVersionCount: result.paragraphVersionIds.length,
              imageParagraphVersionCount: result.imageParagraphVersionIds.length,
              provider: newEntryResult.meta.provider ?? null,
              model: newEntryResult.meta.model ?? null,
              usedFallback: newEntryResult.meta.usedFallback,
              fallbackReason: newEntryResult.meta.fallbackReason ?? null,
            });
          }
        }
      }

      return this.prisma.rewriteJob.update({
        where: { id: job.id },
        data: {
          status: JobStatus.COMPLETED,
          finishedAt: new Date(),
          payload: this.mergeJobPayload(job.payload, {
            mode: forceFallback ? 'dev_fallback' : 'llm',
            createdEntries,
            createdTitleRevisionIds,
            createdParagraphVersionIds,
            trustedDocumentIds: trustedDocuments.map((item) => item.id),
            entryUpdates,
            reusedEntries,
            newEntryDrafts,
            phase: 'completed',
            strategy,
            executionTrace,
            debugLog,
          }),
        },
      });
    } catch (error) {
      this.pushDebugLog(debugLog, 'drafting', 'Rewrite drafting failed', {
        error: error instanceof Error ? error.message : 'Unknown rewrite error',
      });
      return this.prisma.rewriteJob.update({
        where: { id: job.id },
        data: {
          status: JobStatus.FAILED,
          finishedAt: new Date(),
          error: error instanceof Error ? error.message : 'Unknown rewrite error',
          payload: this.mergeJobPayload(job.payload, {
            phase: 'failed',
            debugLog,
          }),
        },
      });
    }
  }

  private async loadTrustedDocuments(bookId: string, scope: RewriteScope) {
    return this.prisma.trustedDocument.findMany({
      where: {
        bookLinks: {
          some: {
            bookId,
          },
        },
        status: TrustedDocumentStatus.APPROVED,
        isActive: true,
        id:
          scope.trustedDocumentIds && scope.trustedDocumentIds.length > 0
            ? { in: scope.trustedDocumentIds }
            : undefined,
      },
      include: {
        fragments: {
          orderBy: [{ sequenceIndex: 'asc' }, { createdAt: 'asc' }],
        },
        sourceBlocks: {
          orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
        },
        artifacts: {
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  private getRewriteStrategy(scope: RewriteScope): RewriteStrategySnapshot {
    const contentMode =
      scope.strategy?.contentMode === 'source_preserving'
        ? 'source_preserving'
        : 'knowledge_compile';
    const structureMode =
      scope.strategy?.structureMode === 'source_headings' ||
      scope.strategy?.structureMode === 'single_entry'
        ? scope.strategy.structureMode
        : 'ai_planned';

    return {
      contentMode,
      structureMode,
    };
  }

  private buildEntryPlanForStrategy(
    trustedDocument: TrustedDocumentWithFragments,
    plannerFragments: Array<{
      id: string;
      content: string;
      summary: string | null;
      locator: unknown;
      headingPath?: string[] | null;
      artifactRefs?: string[] | null;
    }>,
    strategy: RewriteStrategySnapshot,
  ) {
    if (strategy.structureMode === 'ai_planned') {
      return this.buildEntryPlanFallback(trustedDocument);
    }

    if (strategy.contentMode === 'source_preserving' && trustedDocument.sourceBlocks.length > 0) {
      return this.buildSourceBlockStructuredEntryPlan({
        trustedDocument,
        structureMode: strategy.structureMode,
      });
    }

    return this.rewriteGenerationService.buildSourceStructuredEntryPlan({
      trustedDocumentTitle: trustedDocument.title,
      fragments: plannerFragments,
      structureMode: strategy.structureMode,
    }).entries;
  }

  private async planTrustedDocumentEntries(input: {
    bookName: string;
    trustedDocument: TrustedDocumentWithFragments;
    fragments: Array<{
      id: string;
      content: string;
      summary: string | null;
      locator: unknown;
      headingPath?: string[] | null;
      artifactRefs?: string[] | null;
    }>;
    existingEntryTitles: string[];
    strategy: RewriteStrategySnapshot;
  }) {
    if (input.strategy.structureMode === 'ai_planned') {
      return this.rewriteGenerationService.generateEntryPlan({
        bookName: input.bookName,
        trustedDocumentTitle: input.trustedDocument.title,
        artifacts: this.getTrustedDocumentArtifacts(input.trustedDocument),
        fragments: input.fragments,
        existingEntryTitles: input.existingEntryTitles,
      });
    }

    if (
      input.strategy.contentMode === 'source_preserving' &&
      input.trustedDocument.sourceBlocks.length > 0
    ) {
      const entries = this.buildSourceBlockStructuredEntryPlan({
        trustedDocument: input.trustedDocument,
        structureMode: input.strategy.structureMode,
      });
      return {
        entries,
        meta: {
          provider: null,
          model: 'source_blocks',
          usedFallback: false,
          fallbackReason: null,
        },
      };
    }

    return this.rewriteGenerationService.buildSourceStructuredEntryPlan({
      trustedDocumentTitle: input.trustedDocument.title,
      fragments: input.fragments,
      structureMode: input.strategy.structureMode,
    });
  }

  private buildSourceBlockStructuredEntryPlan(input: {
    trustedDocument: TrustedDocumentWithFragments;
    structureMode: Extract<RewriteStructureMode, 'source_headings' | 'single_entry'>;
  }): EntryPlanItem[] {
    if (input.structureMode === 'single_entry') {
      return [
        {
          title: input.trustedDocument.title,
          summary: `${input.trustedDocument.title}相关内容整理。`,
          fragmentIds: this.dedupeFragmentIds(
            input.trustedDocument.sourceBlocks.flatMap((block) =>
              this.resolveFragmentIdsForSourceBlock(input.trustedDocument, block),
            ),
          ),
          suggestedParentTitle: null,
        },
      ];
    }

    const groups = new Map<
      string,
      {
        title: string;
        blockOrder: number;
        fragmentIds: string[];
      }
    >();

    for (const block of input.trustedDocument.sourceBlocks) {
      const headingPath = this.toStringArray(block.headingPath) ?? [];
      const headingTitle =
        headingPath[headingPath.length - 1]?.trim() || input.trustedDocument.title;
      const headingKey = this.normalizeSourceHeadingKey(headingTitle) ?? input.trustedDocument.id;
      const fragmentIds = this.resolveFragmentIdsForSourceBlock(input.trustedDocument, block);
      const current = groups.get(headingKey);

      if (current) {
        current.fragmentIds.push(...fragmentIds);
        current.blockOrder = Math.min(current.blockOrder, block.orderIndex);
        continue;
      }

      groups.set(headingKey, {
        title: headingTitle,
        blockOrder: block.orderIndex,
        fragmentIds: [...fragmentIds],
      });
    }

    return [...groups.values()]
      .sort((left, right) => left.blockOrder - right.blockOrder)
      .map((group) => ({
        title: group.title,
        summary: `${group.title}相关内容整理。`,
        fragmentIds: this.dedupeFragmentIds(group.fragmentIds),
        suggestedParentTitle: null,
      }))
      .filter((item) => item.fragmentIds.length > 0);
  }

  private buildPlannedEntryNodes(input: {
    trustedDocument: TrustedDocumentWithFragments;
    plans: EntryPlanItem[];
    strategy: RewriteStrategySnapshot;
    existingEntries: EntryPlacementContext[];
  }): PlannedEntryNode[] {
    if (input.trustedDocument.sourceBlocks.length > 0) {
      if (input.strategy.structureMode === 'single_entry') {
        return [
          {
            nodeId: `${input.trustedDocument.id}:0`,
            action: 'create',
            targetEntryId: null,
            title: input.plans[0]?.title ?? input.trustedDocument.title,
            summary:
              input.plans[0]?.summary ??
              `${input.plans[0]?.title ?? input.trustedDocument.title}相关内容整理。`,
            parentNodeId: null,
            parentEntryId: null,
            orderIndex: 0,
            fragmentIds: this.dedupeFragmentIds(
              input.trustedDocument.sourceBlocks.flatMap((block) =>
                this.resolveFragmentIdsForSourceBlock(input.trustedDocument, block),
              ),
            ),
            sourceBlockIds: input.trustedDocument.sourceBlocks.map((block) => block.id),
          },
        ];
      }

      if (input.strategy.structureMode === 'source_headings') {
        return this.buildSourceHeadingNodesFromSourceBlocks(input.trustedDocument);
      }
    }

    if (input.strategy.contentMode === 'knowledge_compile') {
      return this.buildKnowledgeCompilePlannedNodes(input);
    }

    return input.plans.map((plan, index) => ({
      nodeId: `${input.trustedDocument.id}:${index}`,
      action: 'create',
      targetEntryId: null,
      title: plan.title,
      summary: plan.summary,
      parentNodeId: null,
      parentEntryId: null,
      orderIndex: index,
      fragmentIds: this.dedupeFragmentIds(plan.fragmentIds),
      sourceBlockIds: [],
    }));
  }

  private buildKnowledgeCompilePlannedNodes(input: {
    trustedDocument: TrustedDocumentWithFragments;
    plans: EntryPlanItem[];
    strategy: RewriteStrategySnapshot;
    existingEntries: EntryPlacementContext[];
  }): PlannedEntryNode[] {
    const allSourceBlockIds = input.trustedDocument.sourceBlocks.map((block) => block.id);
    const existingTitles = input.existingEntries.map((entry) => ({
      id: entry.id,
      title:
        entry.latestApprovedTitleRevision?.title ??
        entry.titleRevisions[0]?.title ??
        '',
    }));

    const draftNodes = input.plans.map((plan, index) => {
      const normalizedTitle = this.normalizeSourceHeadingKey(plan.title) ?? plan.title;
      const matchedExisting = existingTitles.find((entry) => {
        const existingTitleKey = this.normalizeSourceHeadingKey(entry.title) ?? entry.title;
        return (
          existingTitleKey === normalizedTitle ||
          existingTitleKey.includes(normalizedTitle) ||
          normalizedTitle.includes(existingTitleKey)
        );
      });

      return {
        nodeId: `${input.trustedDocument.id}:${index}`,
        action: matchedExisting ? ('update' as const) : ('create' as const),
        targetEntryId: matchedExisting?.id ?? null,
        title: plan.title,
        summary: plan.summary,
        parentTitle: plan.suggestedParentTitle?.trim() || null,
        orderIndex: index,
        fragmentIds: this.dedupeFragmentIds(plan.fragmentIds),
        sourceBlockIds:
          this.resolveSourceBlockIdsForFragmentIds(input.trustedDocument, plan.fragmentIds).length > 0
            ? this.resolveSourceBlockIdsForFragmentIds(input.trustedDocument, plan.fragmentIds)
            : allSourceBlockIds,
      };
    });

    const nodeIdByTitle = new Map(
      draftNodes.map((node) => [
        this.normalizeSourceHeadingKey(node.title) ?? node.title,
        node.nodeId,
      ] as const),
    );

    return draftNodes.map((node) => ({
      nodeId: node.nodeId,
      action: node.action,
      targetEntryId: node.targetEntryId,
      title: node.title,
      summary: node.summary,
      parentNodeId: node.parentTitle
        ? nodeIdByTitle.get(this.normalizeSourceHeadingKey(node.parentTitle) ?? node.parentTitle) ??
          null
        : null,
      parentEntryId: null,
      orderIndex: node.orderIndex,
      fragmentIds: node.fragmentIds,
      sourceBlockIds: node.sourceBlockIds,
    }));
  }

  private async buildKnowledgeCompilePlannedNodesWithAi(input: {
    bookName: string;
    trustedDocument: TrustedDocumentWithFragments;
    plans: EntryPlanItem[];
    existingEntries: EntryPlacementContext[];
  }) {
    const result = await this.rewriteGenerationService.generateEntryNodePlan({
      bookName: input.bookName,
      trustedDocumentTitle: input.trustedDocument.title,
      plannedEntries: input.plans,
      existingEntries: input.existingEntries.map((entry) => ({
        entryId: entry.id,
        title:
          entry.latestApprovedTitleRevision?.title ??
          entry.titleRevisions[0]?.title ??
          '',
        summary: entry.content,
        parentEntryId: entry.parentEntryId,
      })),
      sourceBlocks: input.trustedDocument.sourceBlocks.map((block) => ({
        id: block.id,
        blockType: block.blockType,
        headingPath: this.toStringArray(block.headingPath),
        summary: block.summary,
        content: block.content ? block.content.slice(0, 400) : null,
      })),
    });

    const nodes: PlannedEntryNode[] = result.nodes.map((node: PlannedEntryNodeCandidate, index) => {
      const nodeId = `${input.trustedDocument.id}:${index}`;
      return {
        nodeId,
        action: node.action,
        targetEntryId: node.targetEntryId,
        title: node.title,
        summary: node.summary,
        parentNodeId: null,
        parentEntryId: null,
        orderIndex: node.orderIndex,
        fragmentIds: this.dedupeFragmentIds(
          node.sourceBlockIds.flatMap((sourceBlockId) =>
            this.resolveFragmentIdsForSourceBlockId(input.trustedDocument, sourceBlockId),
          ),
        ),
        sourceBlockIds: [...new Set(node.sourceBlockIds)],
      };
    });

    const nodeIdByRef = new Map(
      result.nodes.map((node, index) => [node.nodeRef, nodes[index].nodeId] as const),
    );

    for (const [index, node] of result.nodes.entries()) {
      if (node.parentRef) {
        nodes[index].parentNodeId = nodeIdByRef.get(node.parentRef) ?? null;
      }
      if (node.targetEntryId && (node.action === 'update' || node.action === 'reuse')) {
        nodes[index].parentEntryId = null;
      }
    }

    this.repairPlannedNodeHierarchyFromSourceBlocks(input.trustedDocument, nodes);

    return {
      nodes,
      meta: result.meta,
    };
  }

  private buildSourceHeadingNodesFromSourceBlocks(
    trustedDocument: TrustedDocumentWithFragments,
  ): PlannedEntryNode[] {
    const nodesByPath = new Map<
      string,
      PlannedEntryNode & {
        pathParts: string[];
        blockOrder: number;
      }
    >();

    const fallbackRootPath = [trustedDocument.title];

    for (const block of trustedDocument.sourceBlocks) {
      const headingPath = this.toStringArray(block.headingPath) ?? [];
      const pathParts = headingPath.length > 0 ? headingPath : fallbackRootPath;
      const pathKey = pathParts.join(' > ');
      const parentPathKey =
        pathParts.length > 1 ? pathParts.slice(0, -1).join(' > ') : null;
      const title = pathParts[pathParts.length - 1] ?? trustedDocument.title;
      const current = nodesByPath.get(pathKey);
      const fragmentIds = this.resolveFragmentIdsForSourceBlock(trustedDocument, block);

      if (current) {
        current.sourceBlockIds.push(block.id);
        current.fragmentIds.push(...fragmentIds);
        current.blockOrder = Math.min(current.blockOrder, block.orderIndex);
        continue;
      }

      nodesByPath.set(pathKey, {
        nodeId: '',
        action: 'create',
        targetEntryId: null,
        title,
        summary: `${title}相关内容整理。`,
        parentNodeId: parentPathKey,
        parentEntryId: null,
        orderIndex: 0,
        fragmentIds: [...fragmentIds],
        sourceBlockIds: [block.id],
        pathParts,
        blockOrder: block.orderIndex,
      });
    }

    const orderedNodes = [...nodesByPath.entries()]
      .sort((left, right) => {
        const depthDiff = left[1].pathParts.length - right[1].pathParts.length;
        if (depthDiff !== 0) {
          return depthDiff;
        }
        return left[1].blockOrder - right[1].blockOrder;
      })
      .map(([pathKey, node], index) => ({
        ...node,
        nodeId: `${trustedDocument.id}:${index}`,
        parentNodeId: node.parentNodeId ? node.parentNodeId : null,
        orderIndex: index,
        fragmentIds: this.dedupeFragmentIds(node.fragmentIds),
        sourceBlockIds: [...new Set(node.sourceBlockIds)],
        pathKey,
      }));

    const nodeIdByPathKey = new Map(
      orderedNodes.map((node) => [node.pathKey, node.nodeId] as const),
    );

    return orderedNodes.map((node) => ({
      nodeId: node.nodeId,
      action: node.action,
      targetEntryId: node.targetEntryId,
      title: node.title,
      summary: node.summary,
      parentNodeId: node.parentNodeId ? nodeIdByPathKey.get(node.parentNodeId) ?? null : null,
      parentEntryId: null,
      orderIndex: node.orderIndex,
      fragmentIds: node.fragmentIds,
      sourceBlockIds: node.sourceBlockIds,
    }));
  }

  private resolveSourceBlockIdsForFragmentIds(
    trustedDocument: TrustedDocumentWithFragments,
    fragmentIds: string[],
  ) {
    const fragmentIdSet = new Set(fragmentIds);

    return trustedDocument.sourceBlocks
      .filter((block) =>
        this.resolveFragmentIdsForSourceBlock(trustedDocument, block).some((fragmentId) =>
          fragmentIdSet.has(fragmentId),
        ),
      )
      .map((block) => block.id);
  }

  private resolveFragmentIdsForSourceBlockId(
    trustedDocument: TrustedDocumentWithFragments,
    sourceBlockId: string,
  ) {
    const sourceBlock = trustedDocument.sourceBlocks.find((block) => block.id === sourceBlockId);
    if (!sourceBlock) {
      return [];
    }

    return this.resolveFragmentIdsForSourceBlock(trustedDocument, sourceBlock);
  }

  private repairPlannedNodeHierarchyFromSourceBlocks(
    trustedDocument: TrustedDocumentWithFragments,
    nodes: PlannedEntryNode[],
  ) {
    if (nodes.some((node) => node.parentNodeId)) {
      return;
    }

    const nodeIdByTitle = new Map(
      nodes.map((node) => [
        this.normalizeSourceHeadingKey(node.title) ?? node.title,
        node.nodeId,
      ] as const),
    );

    for (const node of nodes) {
      const candidateSourceBlocks = trustedDocument.sourceBlocks.filter((block) =>
        node.sourceBlockIds.includes(block.id),
      );
      const headingPath = candidateSourceBlocks
        .map((block) => this.toStringArray(block.headingPath) ?? [])
        .find((path) => path.length >= 2);

      if (!headingPath || headingPath.length < 2) {
        continue;
      }

      const parentTitle = headingPath[headingPath.length - 2]?.trim();
      if (!parentTitle) {
        continue;
      }

      const parentNodeId =
        nodeIdByTitle.get(this.normalizeSourceHeadingKey(parentTitle) ?? parentTitle) ?? null;

      if (parentNodeId && parentNodeId !== node.nodeId) {
        node.parentNodeId = parentNodeId;
      }
    }
  }

  private selectSourceBlocksForPlannedNode(
    trustedDocument: TrustedDocumentWithFragments,
    plannedNode: PlannedEntryNode | null,
    fallbackFragmentIds: string[],
  ): RewriteSourceBlockInput[] {
    const selectedSourceBlocks =
      plannedNode?.sourceBlockIds?.length
        ? trustedDocument.sourceBlocks.filter((block) =>
            plannedNode.sourceBlockIds.includes(block.id),
          )
        : trustedDocument.sourceBlocks.filter((block) =>
            this.resolveFragmentIdsForSourceBlock(trustedDocument, block).some((fragmentId) =>
              fallbackFragmentIds.includes(fragmentId),
            ),
          );

    return selectedSourceBlocks.map((block) => ({
      id: block.id,
      blockType: block.blockType,
      headingPath: this.toStringArray(block.headingPath),
      summary: block.summary,
      content: block.content,
    }));
  }

  private toEntryPlanItem(node: PlannedEntryNode): EntryPlanItem {
    return {
      title: node.title,
      summary: node.summary,
      fragmentIds: node.fragmentIds,
      suggestedParentTitle: null,
    };
  }

  private async generateNewEntryForStrategy(input: {
    bookName: string;
    trustedDocument: TrustedDocumentWithFragments;
    selectedFragments: RelevantFragment[];
    selectedSourceBlocks?: RewriteSourceBlockInput[];
    planItem: EntryPlanItem;
    knownTitles: string[];
    strategy: RewriteStrategySnapshot;
  }) {
    const rewriteFragments = input.selectedFragments.map((fragment) => ({
      id: fragment.id,
      content: fragment.content,
      summary: fragment.summary,
      locator: fragment.locator,
      headingPath: this.toStringArray(fragment.headingPath),
      artifactRefs: this.toStringArray(fragment.artifactRefs),
    }));

    if (input.strategy.contentMode === 'source_preserving') {
      return this.rewriteGenerationService.generateSourcePreservingEntryCandidate({
        bookName: input.bookName,
        trustedDocumentTitle: input.trustedDocument.title,
        plannedTitle: input.planItem.title,
        plannedSummary: input.planItem.summary,
        structureMode: input.strategy.structureMode,
        artifacts: this.getTrustedDocumentArtifacts(input.trustedDocument),
        fragments: rewriteFragments,
      });
    }

    return this.rewriteGenerationService.generateNewEntryCandidate({
      bookName: input.bookName,
      trustedDocumentTitle: input.trustedDocument.title,
      plannedTitle: input.planItem.title,
      plannedSummary: input.planItem.summary,
      sourceBlocks: input.selectedSourceBlocks,
      artifacts: this.getTrustedDocumentArtifacts(input.trustedDocument),
      fragments: rewriteFragments,
      existingEntryTitles: input.knownTitles,
    });
  }

  private async clearAllParagraphBlocksForBook(bookId: string) {
    const entryIds = (
      await this.prisma.entry.findMany({
        where: { bookId },
        select: { id: true },
      })
    ).map((entry) => entry.id);

    if (!entryIds.length) {
      return;
    }

    const paragraphBlocks = await this.prisma.paragraphBlock.findMany({
      where: {
        entryId: { in: entryIds },
      },
      select: { id: true },
    });
    const paragraphBlockIds = paragraphBlocks.map((block) => block.id);

    if (!paragraphBlockIds.length) {
      return;
    }

    const paragraphVersions = await this.prisma.paragraphVersion.findMany({
      where: {
        paragraphBlockId: { in: paragraphBlockIds },
      },
      select: { id: true },
    });
    const paragraphVersionIds = paragraphVersions.map((version) => version.id);

    const evidenceBindings = paragraphVersionIds.length
      ? await this.prisma.paragraphEvidenceBinding.findMany({
          where: {
            paragraphVersionId: { in: paragraphVersionIds },
          },
          select: { evidenceSetId: true },
        })
      : [];
    const evidenceSetIds = [...new Set(evidenceBindings.map((binding) => binding.evidenceSetId))];

    await this.prisma.$transaction(async (tx) => {
      if (paragraphVersionIds.length) {
        await tx.reviewTask.deleteMany({
          where: {
            targetType: ReviewTargetType.PARAGRAPH_VERSION,
            targetId: { in: paragraphVersionIds },
          },
        });

        await tx.paragraphEvidenceBinding.deleteMany({
          where: {
            paragraphVersionId: { in: paragraphVersionIds },
          },
        });
      }

      if (evidenceSetIds.length) {
        await tx.evidenceSetFragment.deleteMany({
          where: { evidenceSetId: { in: evidenceSetIds } },
        });
        await tx.evidenceSet.deleteMany({
          where: { id: { in: evidenceSetIds } },
        });
      }

      if (paragraphVersionIds.length) {
        await tx.paragraphVersion.deleteMany({
          where: { id: { in: paragraphVersionIds } },
        });
      }

      await tx.entry.updateMany({
        where: { id: { in: entryIds } },
        data: { updatedAt: new Date() },
      });

      await tx.paragraphBlock.deleteMany({
        where: { id: { in: paragraphBlockIds } },
      });
    });
  }

  private async loadTargetEntries(bookId: string, scope: RewriteScope) {
    if (!scope.entryIds?.length) {
      return [];
    }

    return this.prisma.entry.findMany({
      where: {
        id: { in: scope.entryIds },
        bookId,
      },
      include: {
        latestApprovedTitleRevision: true,
        paragraphBlocks: {
          where: { status: ParagraphBlockStatus.ACTIVE },
          orderBy: { orderIndex: 'asc' },
          include: {
            latestApprovedVersion: {
              include: {
                evidenceBindings: true,
              },
            },
          },
        },
      },
    });
  }

  private async loadEntriesByIds(bookId: string, entryIds: string[]) {
    if (!entryIds.length) {
      return [];
    }

    return this.prisma.entry.findMany({
      where: {
        id: { in: entryIds },
        bookId,
      },
      include: {
        latestApprovedTitleRevision: true,
        paragraphBlocks: {
          where: { status: ParagraphBlockStatus.ACTIVE },
          orderBy: { orderIndex: 'asc' },
          include: {
            latestApprovedVersion: {
              include: {
                evidenceBindings: true,
              },
            },
          },
        },
      },
    });
  }

  private async selectRelevantFragmentsForEntry(
    entry: EntryWithReviewContext,
    trustedDocuments: TrustedDocumentWithFragments[],
  ) {
    const query = this.buildEntryRewriteQuery(entry);
    const fragmentMap = new Map(
      trustedDocuments.flatMap((document) =>
        document.fragments.map((fragment) => [
          fragment.id,
          { ...fragment, trustedDocumentTitle: document.title } as RelevantFragment,
        ]),
      ),
    );

    const searchResults = await this.searchService.retrieveFragments({
      query,
      bookId: entry.bookId,
      trustedDocumentIds: trustedDocuments.map((document) => document.id),
      limit: 8,
    });

    const fragments = searchResults
      .map((result) => fragmentMap.get(result.fragmentId) ?? null)
      .filter((fragment): fragment is RelevantFragment => Boolean(fragment));

    if (fragments.length) {
      return { query, fragments };
    }

    return {
      query,
      fragments: this.selectRelevantFragmentsForEntryFallback(entry, trustedDocuments),
    };
  }

  private selectRelevantFragmentsForEntryFallback(
    entry: EntryWithReviewContext,
    trustedDocuments: TrustedDocumentWithFragments[],
  ) {
    const query = this.buildEntryRewriteQuery(entry);
    const terms = new Set(this.tokenize(query));

    return trustedDocuments
      .flatMap((document) =>
        document.fragments.map((fragment) => ({
          ...fragment,
          trustedDocumentTitle: document.title,
          score: this.scoreFragment(fragment.content, terms),
        })),
      )
      .sort((left, right) => right.score - left.score)
      .slice(0, 8)
      .map(({ score: _score, ...fragment }) => fragment);
  }

  private async selectRelevantFragmentsForNewEntry(
    trustedDocument: TrustedDocumentWithFragments,
    bookId: string,
  ) {
    const query = this.buildNewEntryRewriteQuery(trustedDocument);
    const fragmentMap = new Map(
      trustedDocument.fragments.map((fragment) => [
        fragment.id,
        { ...fragment, trustedDocumentTitle: trustedDocument.title } as RelevantFragment,
      ]),
    );

    const searchResults = await this.searchService.retrieveFragments({
      query,
      bookId,
      trustedDocumentIds: [trustedDocument.id],
      limit: 8,
    });

    const fragments = searchResults
      .map((result) => fragmentMap.get(result.fragmentId) ?? null)
      .filter((fragment): fragment is RelevantFragment => Boolean(fragment));

    return {
      query,
      fragments:
        fragments.length > 0
          ? fragments
          : trustedDocument.fragments.slice(0, 8).map((fragment) => ({
              ...fragment,
              trustedDocumentTitle: trustedDocument.title,
            })),
    };
  }

  private scoreFragment(content: string, terms: Set<string>) {
    const normalized = content.toLowerCase();
    let score = 0;

    for (const term of terms) {
      if (normalized.includes(term)) {
        score += term.length > 4 ? 3 : 1;
      }
    }

    return score + Math.min(normalized.length / 400, 1);
  }

  private buildEntryRewriteQuery(entry: EntryWithReviewContext) {
    const title = this.getEntryTitle(entry);
    const paragraphSample = entry.paragraphBlocks
      .map((block) => block.latestApprovedVersion?.content ?? '')
      .filter(Boolean)
      .slice(0, 3)
      .join('\n');

    return [title, paragraphSample].filter(Boolean).join('\n');
  }

  private buildNewEntryRewriteQuery(trustedDocument: TrustedDocumentWithFragments) {
    const fragmentSummary = trustedDocument.fragments
      .map((fragment) => fragment.summary ?? fragment.content.slice(0, 180))
      .slice(0, 3)
      .join('\n');

    return [trustedDocument.title, fragmentSummary].filter(Boolean).join('\n');
  }

  private tokenize(input: string) {
    return input
      .toLowerCase()
      .split(/[^a-z0-9\u4e00-\u9fa5]+/)
      .map((term) => term.trim())
      .filter((term) => term.length >= 2);
  }

  private dedupeFragmentIds(fragmentIds: string[]) {
    return [...new Set(fragmentIds.filter((fragmentId) => fragmentId.trim().length > 0))];
  }

  private getExecutionTrace(payload: Prisma.JsonValue | null): RewriteExecutionTrace {
    const current =
      payload && typeof payload === 'object' && !Array.isArray(payload)
        ? (payload as Record<string, unknown>)
        : {};
    const trace =
      current.executionTrace &&
      typeof current.executionTrace === 'object' &&
      !Array.isArray(current.executionTrace)
        ? (current.executionTrace as Record<string, unknown>)
        : {};

    return {
      planning: Array.isArray(trace.planning) ? (trace.planning as RewriteExecutionTrace['planning']) : [],
      drafting: Array.isArray(trace.drafting) ? (trace.drafting as RewriteExecutionTrace['drafting']) : [],
      imageDrafting: Array.isArray(trace.imageDrafting)
        ? (trace.imageDrafting as RewriteExecutionTrace['imageDrafting'])
        : [],
    };
  }

  private mergeJobPayload(payload: Prisma.JsonValue | null, patch: Record<string, unknown>) {
    const current =
      payload && typeof payload === 'object' && !Array.isArray(payload)
        ? (payload as Record<string, unknown>)
        : {};

    return {
      ...current,
      ...patch,
    } as Prisma.InputJsonValue;
  }

  private getPlannedEntryDrafts(payload: Prisma.JsonValue | null): PlannedTrustedDocumentDraft[] {
    const current =
      payload && typeof payload === 'object' && !Array.isArray(payload)
        ? (payload as Record<string, unknown>)
        : {};
    return Array.isArray(current.plannedEntryDrafts)
      ? (current.plannedEntryDrafts as PlannedTrustedDocumentDraft[])
      : [];
  }

  private getPlannedEntryNodes(payload: Prisma.JsonValue | null): PlannedTrustedDocumentNodeSet[] {
    const current =
      payload && typeof payload === 'object' && !Array.isArray(payload)
        ? (payload as Record<string, unknown>)
        : {};
    return Array.isArray(current.plannedEntryNodes)
      ? (current.plannedEntryNodes as PlannedTrustedDocumentNodeSet[])
      : [];
  }

  private async loadExistingEntryContext(bookId: string): Promise<EntryPlacementContext[]> {
    const entries = await this.prisma.entry.findMany({
      where: { bookId },
      include: {
        latestApprovedTitleRevision: true,
        titleRevisions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    return entries.map((entry) => ({
      id: entry.id,
      parentEntryId: entry.parentEntryId,
      entryType: entry.entryType,
      content: entry.content,
      orderIndex: entry.orderIndex,
      latestApprovedTitleRevision: entry.latestApprovedTitleRevision,
      titleRevisions: entry.titleRevisions.map((revision) => ({
        title: revision.title,
      })),
    }));
  }

  private async applyNewEntryCandidate(input: {
    jobId: string;
    bookId: string;
    triggeredById: string;
    trustedDocument: TrustedDocumentWithFragments;
    candidate: NewEntryRewriteCandidate;
    existingEntries: EntryPlacementContext[];
    usedImageArtifactIds?: Set<string>;
    strategy: RewriteStrategySnapshot;
    plannedNode?: PlannedEntryNode | null;
    createdEntryIdsByNodeId?: Map<string, string>;
  }) {
    const sourcePreservingBlocks =
      input.strategy.contentMode === 'source_preserving'
        ? input.strategy.structureMode === 'single_entry'
          ? await this.buildFormattedSourcePreservingSingleEntryBlocks(
              input.trustedDocument,
            )
          : input.strategy.structureMode === 'source_headings'
            ? await this.buildFormattedSourcePreservingHeadingBlocks(
                input.trustedDocument,
                input.candidate,
                input.plannedNode ?? null,
              )
            : null
        : null;

    return this.prisma.$transaction(async (tx) => {
      const placement = this.computeNewEntryPlacement({
        candidate: input.candidate,
        trustedDocument: input.trustedDocument,
        existingEntries: input.existingEntries,
        plannedNode: input.plannedNode ?? null,
        createdEntryIdsByNodeId: input.createdEntryIdsByNodeId ?? new Map(),
      });

      const entry = await tx.entry.create({
        data: {
          bookId: input.bookId,
          parentEntryId: placement.parentEntryId,
          entryType: EntryType.ENTRY,
          content: input.candidate.summary,
          orderIndex: placement.orderIndex,
          slug: this.buildEntrySlug(input.candidate.title, randomUUID()),
          status: EntryStatus.ACTIVE,
          createdById: input.triggeredById,
        },
      });

      const titleRevision = await tx.entryTitleRevision.create({
        data: {
          entryId: entry.id,
          title: input.candidate.title,
          status: RevisionStatus.PENDING_REVIEW,
          createdById: input.triggeredById,
          sourceRewriteJobId: input.jobId,
        },
      });

      await tx.reviewTask.create({
        data: {
          bookId: input.bookId,
          targetType: ReviewTargetType.ENTRY_TITLE_REVISION,
          targetId: titleRevision.id,
          status: ReviewTaskStatus.PENDING,
          createdById: input.triggeredById,
          sourceRewriteJobId: input.jobId,
        },
      });

      const fragmentMap = new Map(
        input.trustedDocument.fragments.map((fragment) => [fragment.id, fragment]),
      );
      const paragraphVersionIds: string[] = [];
      const contentBlocks: CreatedContentBlock[] = [];
      let nextOrderIndex = 0;

      if (
        input.strategy.contentMode === 'source_preserving' &&
        (input.strategy.structureMode === 'single_entry' ||
          input.strategy.structureMode === 'source_headings') &&
        sourcePreservingBlocks
      ) {
        const orderedResult = await this.createSourcePreservingSingleEntryBlocks(tx, {
          entryId: entry.id,
          bookId: input.bookId,
          jobId: input.jobId,
          triggeredById: input.triggeredById,
          trustedDocument: input.trustedDocument,
          blocks: sourcePreservingBlocks,
        });

        return {
          entryId: entry.id,
          parentEntryId: placement.parentEntryId,
          entryType: EntryType.ENTRY,
          orderIndex: placement.orderIndex,
          titleRevisionId: titleRevision.id,
          paragraphVersionIds: orderedResult.contentParagraphVersionIds,
          imageParagraphVersionIds: orderedResult.imageParagraphVersionIds,
        };
      }

      for (const [index, paragraph] of input.candidate.paragraphs.entries()) {
        const paragraphBlock = await tx.paragraphBlock.create({
          data: {
            entryId: entry.id,
            blockType: ParagraphBlockType.CONTENT,
            status: ParagraphBlockStatus.ACTIVE,
            orderIndex: index,
            createdById: input.triggeredById,
          },
        });
        nextOrderIndex = index + 1;

        const paragraphVersion = await tx.paragraphVersion.create({
          data: {
            paragraphBlockId: paragraphBlock.id,
            content: paragraph.content,
            status: RevisionStatus.PENDING_REVIEW,
            changeType: ParagraphChangeType.INSERT,
            createdById: input.triggeredById,
            sourceRewriteJobId: input.jobId,
          },
        });

        const fragmentIds = paragraph.fragmentIds.filter((fragmentId) =>
          fragmentMap.has(fragmentId),
        );

        const evidenceSetId = await this.createEvidenceSet(tx, {
          createdById: input.triggeredById,
          name: `${input.candidate.title} Evidence ${index + 1}`,
          explanation: paragraph.explanation,
          fragmentIds,
        });

        await tx.paragraphEvidenceBinding.create({
          data: {
            paragraphVersionId: paragraphVersion.id,
            evidenceSetId,
            bindingType: EvidenceBindingType.NEW,
          },
        });

        await tx.reviewTask.create({
          data: {
            bookId: input.bookId,
            targetType: ReviewTargetType.PARAGRAPH_VERSION,
            targetId: paragraphVersion.id,
            status: ReviewTaskStatus.PENDING,
            createdById: input.triggeredById,
            sourceRewriteJobId: input.jobId,
          },
        });

        paragraphVersionIds.push(paragraphVersion.id);
        contentBlocks.push({
          blockId: paragraphBlock.id,
          orderIndex: index,
          content: paragraph.content,
          fragmentIds,
        });
      }

      const imageParagraphVersionIds = await this.appendImageBlocksForEntry(tx, {
        entryId: entry.id,
        bookId: input.bookId,
        jobId: input.jobId,
        triggeredById: input.triggeredById,
        entryTitle: input.candidate.title,
        entrySummary: input.candidate.summary,
        trustedDocument: input.trustedDocument,
        fragmentMap,
        contentBlocks,
        paragraphs: input.candidate.paragraphs,
        nextOrderIndex,
        usedImageArtifactIds: input.usedImageArtifactIds,
        contentMode: input.strategy.contentMode,
      });

      return {
        entryId: entry.id,
        parentEntryId: placement.parentEntryId,
        entryType: EntryType.ENTRY,
        orderIndex: placement.orderIndex,
        titleRevisionId: titleRevision.id,
        paragraphVersionIds,
        imageParagraphVersionIds,
      };
    });
  }

  private async createSourcePreservingSingleEntryBlocks(
    tx: Prisma.TransactionClient,
    input: {
      entryId: string;
      bookId: string;
      jobId: string;
      triggeredById: string;
      trustedDocument: TrustedDocumentWithFragments;
      blocks: SourcePreservingSingleEntryBlock[];
    },
  ) {
    const contentParagraphVersionIds: string[] = [];
    const imageParagraphVersionIds: string[] = [];
    let orderIndex = 0;

    this.logger.log(
      `[source_preserving_single_entry] Persisting blocks for trusted document ${input.trustedDocument.id} (${input.blocks.length} blocks)`,
    );

    for (const block of input.blocks) {
      const paragraphBlock = await tx.paragraphBlock.create({
        data: {
          entryId: input.entryId,
          blockType:
            block.kind === 'image'
              ? ParagraphBlockType.IMAGE
              : ParagraphBlockType.CONTENT,
          status: ParagraphBlockStatus.ACTIVE,
          orderIndex,
          createdById: input.triggeredById,
        },
      });
      orderIndex += 1;

      const paragraphVersion = await tx.paragraphVersion.create({
        data: {
          paragraphBlockId: paragraphBlock.id,
          content: block.content,
          status: RevisionStatus.PENDING_REVIEW,
          changeType: ParagraphChangeType.INSERT,
          createdById: input.triggeredById,
          sourceRewriteJobId: input.jobId,
        },
      });

      const evidenceSetId = await this.createEvidenceSet(tx, {
        createdById: input.triggeredById,
        name: `${input.trustedDocument.title} Evidence`,
        explanation: '原文整理模式按可信文档原始顺序保留正文与插图内容。',
        fragmentIds: block.fragmentIds,
      });

      await tx.paragraphEvidenceBinding.create({
        data: {
          paragraphVersionId: paragraphVersion.id,
          evidenceSetId,
          bindingType: EvidenceBindingType.NEW,
        },
      });

      await tx.reviewTask.create({
        data: {
          bookId: input.bookId,
          targetType: ReviewTargetType.PARAGRAPH_VERSION,
          targetId: paragraphVersion.id,
          status: ReviewTaskStatus.PENDING,
          createdById: input.triggeredById,
          sourceRewriteJobId: input.jobId,
        },
      });

      if (block.kind === 'image') {
        imageParagraphVersionIds.push(paragraphVersion.id);
      } else {
        contentParagraphVersionIds.push(paragraphVersion.id);
      }
    }

    return {
      contentParagraphVersionIds,
      imageParagraphVersionIds,
    };
  }

  private async buildFormattedSourcePreservingSingleEntryBlocks(
    trustedDocument: TrustedDocumentWithFragments,
  ): Promise<SourcePreservingSingleEntryBlock[]> {
    const groupedBlocks =
      this.buildSourcePreservingSingleEntryContentBlocks(trustedDocument);
    this.logger.log(
      `[source_preserving_single_entry] Built raw grouped blocks for trusted document ${trustedDocument.id}: ${groupedBlocks.length}`,
    );
    const formattedResults = await Promise.all(
      groupedBlocks.map(async (block, index) => {
        if (block.kind === 'image') {
          return { index, block };
        }

        this.logger.log(
          `[source_preserving_single_entry] Formatting block ${index + 1}/${groupedBlocks.length} for trusted document ${trustedDocument.id}`,
        );

        const formatted =
          await this.rewriteGenerationService.formatSourcePreservingBlockContent({
            trustedDocumentTitle: trustedDocument.title,
            content: block.content,
          });

        if (!formatted.content.trim()) {
          this.logger.warn(
            `[source_preserving_single_entry] Formatted block ${index + 1}/${groupedBlocks.length} became empty and will be skipped for trusted document ${trustedDocument.id}`,
          );
          return null;
        }

        return {
          index,
          block: {
            ...block,
            content: formatted.content,
          },
        };
      }),
    );

    const formattedBlocks = formattedResults
      .filter(
        (
          item,
        ): item is {
          index: number;
          block: SourcePreservingSingleEntryBlock;
        } => Boolean(item),
      )
      .sort((left, right) => left.index - right.index)
      .map((item) => item.block);

    const contentCount = formattedBlocks.filter((block) => block.kind === 'content').length;
    const imageCount = formattedBlocks.filter((block) => block.kind === 'image').length;
    this.logger.log(
      `[source_preserving_single_entry] Formatted blocks for trusted document ${trustedDocument.id}: content=${contentCount}, image=${imageCount}`,
    );

    return formattedBlocks;
  }

  private async buildFormattedSourcePreservingHeadingBlocks(
    trustedDocument: TrustedDocumentWithFragments,
    candidate: NewEntryRewriteCandidate,
    plannedNode: PlannedEntryNode | null,
  ): Promise<SourcePreservingSingleEntryBlock[]> {
    const renderableArtifacts = new Map(
      trustedDocument.artifacts
        .filter((artifact) => artifact.artifactType === 'image')
        .filter((artifact) => this.isRenderableImageArtifact(artifact))
        .map((artifact) => [artifact.artifactKey, artifact] as const),
    );
    const fragmentMap = new Map(
      trustedDocument.fragments.map((fragment) => [fragment.id, fragment] as const),
    );

    const candidateHeadingKey = this.normalizeSourceHeadingKey(candidate.title);
    const candidateFragmentIds = new Set(
      candidate.paragraphs.flatMap((paragraph) => paragraph.fragmentIds),
    );

    const sourceBlockIdSet =
      plannedNode && plannedNode.sourceBlockIds.length > 0
        ? new Set(plannedNode.sourceBlockIds)
        : null;

    const selectedBlocks = trustedDocument.sourceBlocks.filter((block) => {
      if (sourceBlockIdSet) {
        return sourceBlockIdSet.has(block.id);
      }

      const blockHeadingKey = this.normalizeSourceHeadingKey(
        (this.toStringArray(block.headingPath) ?? []).slice(-1)[0] ?? null,
      );
      const headingMatch =
        Boolean(candidateHeadingKey) &&
        Boolean(blockHeadingKey) &&
        blockHeadingKey === candidateHeadingKey;
      const blockContent = (block.content ?? '').trim();
      const contentMatch =
        blockContent.length > 0 &&
        candidate.paragraphs.some(
          (paragraph) =>
            paragraph.content.includes(blockContent.slice(0, Math.min(blockContent.length, 80))) ||
            blockContent.includes(paragraph.content.slice(0, Math.min(paragraph.content.length, 80))),
        );
      const fragmentMatch =
        this.resolveFragmentIdsForSourceBlock(trustedDocument, block).some((fragmentId) =>
          candidateFragmentIds.has(fragmentId),
        );

      return headingMatch || contentMatch || fragmentMatch;
    });

    const sourceBlocks = (selectedBlocks.length > 0
      ? selectedBlocks
      : trustedDocument.sourceBlocks.filter((block) => {
          if (sourceBlockIdSet) {
            return sourceBlockIdSet.has(block.id);
          }
          const blockHeadingKey = this.normalizeSourceHeadingKey(
            (this.toStringArray(block.headingPath) ?? []).slice(-1)[0] ?? null,
          );
          return Boolean(candidateHeadingKey) && blockHeadingKey === candidateHeadingKey;
        })
    ).flatMap<SourcePreservingSingleEntryBlock>((block) => {
      if (block.blockType === ParagraphBlockType.IMAGE) {
        const artifactId = (this.toStringArray(block.artifactRefs) ?? [])[0];
        if (!artifactId) {
          return [];
        }
        const artifact = renderableArtifacts.get(artifactId);
        if (!artifact) {
          return [];
        }

        return [
          {
            kind: 'image',
            content: JSON.stringify({
              trustedDocumentId: trustedDocument.id,
              artifactId,
              alt: artifact.interpretationText ?? artifact.description ?? 'Document image',
              caption: artifact.interpretationText ?? artifact.description ?? null,
            }),
            fragmentIds: this.resolveFragmentIdsForSourceBlock(trustedDocument, block),
          },
        ];
      }

      const content = (block.content ?? '').trim();
      if (!content) {
        return [];
      }

      return [
        {
          kind: 'content',
          content,
          fragmentIds: this.resolveFragmentIdsForSourceBlock(trustedDocument, block),
        },
      ];
    });

    const formattedResults = await Promise.all(
      sourceBlocks.map(async (block, index) => {
        if (block.kind === 'image') {
          return { index, block };
        }

        const formatted =
          await this.rewriteGenerationService.formatSourcePreservingBlockContent({
            trustedDocumentTitle: trustedDocument.title,
            content: block.content,
          });

        if (!formatted.content.trim()) {
          return null;
        }

        return {
          index,
          block: {
            ...block,
            content: formatted.content,
          },
        };
      }),
    );

    return formattedResults
      .filter(
        (
          item,
        ): item is {
          index: number;
          block: SourcePreservingSingleEntryBlock;
        } => Boolean(item),
      )
      .sort((left, right) => left.index - right.index)
      .map((item) => item.block);
  }

  private getDebugLog(payload: Prisma.JsonValue | null): RewriteDebugLogEntry[] {
    const current =
      payload && typeof payload === 'object' && !Array.isArray(payload)
        ? (payload as Record<string, unknown>)
        : {};
    return Array.isArray(current.debugLog)
      ? ([...current.debugLog] as RewriteDebugLogEntry[])
      : [];
  }

  private pushDebugLog(
    debugLog: RewriteDebugLogEntry[],
    stage: string,
    message: string,
    data?: Record<string, unknown>,
  ) {
    const entry: RewriteDebugLogEntry = {
      at: new Date().toISOString(),
      stage,
      message,
      ...(data ? { data } : {}),
    };

    debugLog.push(entry);
    if (debugLog.length > 200) {
      debugLog.splice(0, debugLog.length - 200);
    }

    this.logger.log(
      `[${stage}] ${message}${data ? ` ${JSON.stringify(data)}` : ''}`,
    );
  }

  private buildSourcePreservingSingleEntryContentBlocks(
    trustedDocument: TrustedDocumentWithFragments,
  ): SourcePreservingSingleEntryBlock[] {
    const renderableArtifacts = new Map(
      trustedDocument.artifacts
        .filter((artifact) => artifact.artifactType === 'image')
        .filter((artifact) => this.isRenderableImageArtifact(artifact))
        .map((artifact) => [artifact.artifactKey, artifact] as const),
    );

    if (trustedDocument.sourceBlocks.length > 0) {
      const sourceBlocks = trustedDocument.sourceBlocks.flatMap<SourcePreservingSingleEntryBlock>((block) => {
          if (block.blockType === ParagraphBlockType.IMAGE) {
            const artifactId = (this.toStringArray(block.artifactRefs) ?? [])[0];
            if (!artifactId) {
              return [];
            }
            const artifact = renderableArtifacts.get(artifactId);
            if (!artifact) {
              return [];
            }

            return [
              {
                kind: 'image' as const,
                content: JSON.stringify({
                  trustedDocumentId: trustedDocument.id,
                  artifactId,
                  alt: artifact.interpretationText ?? artifact.description ?? 'Document image',
                  caption: artifact.interpretationText ?? artifact.description ?? null,
                }),
                fragmentIds: this.resolveFragmentIdsForSourceBlock(trustedDocument, block),
              },
            ];
          }

          const content = block.content?.trim();
          if (!content) {
            return [];
          }

          return [
            {
              kind: 'content' as const,
              content,
              fragmentIds: this.resolveFragmentIdsForSourceBlock(trustedDocument, block),
            },
          ];
        });

      return sourceBlocks
        .filter((block) => block.fragmentIds.length > 0);
    }

    const fragmentIdsByHeading = new Map<string, string[]>();
    const fallbackFragmentIds: string[] = [];

    for (const fragment of trustedDocument.fragments) {
      const headingPath = this.toStringArray(fragment.headingPath) ?? [];
      const headingKey = this.normalizeSourceHeadingKey(headingPath[headingPath.length - 1] ?? null);
      if (headingKey) {
        const current = fragmentIdsByHeading.get(headingKey) ?? [];
        current.push(fragment.id);
        fragmentIdsByHeading.set(headingKey, current);
      } else {
        fallbackFragmentIds.push(fragment.id);
      }
    }

    const source = this.injectArtifactMarkdownIntoNormalizedContent(
      trustedDocument.normalizedContent ?? '',
      trustedDocument.id,
      renderableArtifacts,
    );
    const withoutCatalog = source.split(/\n##\s+附件索引[\s\S]*$/)[0]?.trim() ?? '';
    const lines = withoutCatalog.split('\n');
    const blocks: Array<
      | {
          kind: 'content';
          content: string;
          fragmentIds: string[];
        }
      | {
          kind: 'image';
          artifactId: string;
          fragmentIds: string[];
        }
    > = [];

    let currentHeadingKey: string | null = null;
    let currentContentLines: string[] = [];
    let currentFragmentIds: string[] = [...fallbackFragmentIds];

    const flushContent = () => {
      const content = currentContentLines.join('\n').trim();
      if (content) {
        blocks.push({
          kind: 'content',
          content,
          fragmentIds: [...new Set(currentFragmentIds.length ? currentFragmentIds : trustedDocument.fragments.slice(0, 1).map((fragment) => fragment.id))],
        });
      }
      currentContentLines = [];
    };

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
      const imageMatch = line.match(/^!\[[^\]]*]\(([^)]+\/artifacts\/([^)\s]+))\)\s*$/);

      if (headingMatch) {
        flushContent();
        currentHeadingKey = this.normalizeSourceHeadingKey(headingMatch[2]);
        currentFragmentIds = currentHeadingKey
          ? [...(fragmentIdsByHeading.get(currentHeadingKey) ?? fallbackFragmentIds)]
          : [...fallbackFragmentIds];
        currentContentLines = [line];
        continue;
      }

      if (imageMatch) {
        flushContent();
        const artifactId = imageMatch[2];
        const supportingFragmentIds =
          trustedDocument.fragments
            .filter((fragment) =>
              (this.toStringArray(fragment.artifactRefs) ?? []).includes(artifactId),
            )
            .map((fragment) => fragment.id) ??
          [];
        blocks.push({
          kind: 'image',
          artifactId,
          fragmentIds:
            supportingFragmentIds.length > 0
              ? supportingFragmentIds
              : currentFragmentIds.length
                ? [...new Set(currentFragmentIds)]
                : trustedDocument.fragments.slice(0, 1).map((fragment) => fragment.id),
        });
        continue;
      }

      currentContentLines.push(line);
    }

    flushContent();

    return blocks
      .map((block) => {
        if (block.kind === 'content') {
          return block;
        }
        const artifact = renderableArtifacts.get(block.artifactId);
        if (!artifact) {
          return null;
        }
        return {
          kind: 'image' as const,
          content: JSON.stringify({
            trustedDocumentId: trustedDocument.id,
            artifactId: block.artifactId,
            alt: artifact.interpretationText ?? artifact.description ?? 'Document image',
            caption: artifact.interpretationText ?? artifact.description ?? null,
          }),
          fragmentIds: block.fragmentIds,
        };
      })
      .filter((block): block is { kind: 'content' | 'image'; content: string; fragmentIds: string[] } =>
        Boolean(block && block.content.trim().length > 0 && block.fragmentIds.length > 0),
      );
  }

  private resolveFragmentIdsForSourceBlock(
    trustedDocument: TrustedDocumentWithFragments,
    block: TrustedDocumentWithFragments['sourceBlocks'][number],
  ) {
    const headingPath = this.toStringArray(block.headingPath) ?? [];
    const blockArtifactRefs = this.toStringArray(block.artifactRefs) ?? [];
    const blockContent = (block.content ?? '').trim();

    const matched = trustedDocument.fragments
      .filter((fragment) => {
        const fragmentHeadingPath = this.toStringArray(fragment.headingPath) ?? [];
        const fragmentArtifactRefs = this.toStringArray(fragment.artifactRefs) ?? [];
        const sameHeading =
          JSON.stringify(fragmentHeadingPath) === JSON.stringify(headingPath);
        const sameArtifact =
          blockArtifactRefs.length > 0 &&
          blockArtifactRefs.some((artifactRef) => fragmentArtifactRefs.includes(artifactRef));
        const contentOverlap =
          blockContent.length > 0 &&
          (blockContent.includes(fragment.content) || fragment.content.includes(blockContent.slice(0, 120)));

        return sameArtifact || (sameHeading && contentOverlap);
      })
      .map((fragment) => fragment.id);

    if (matched.length > 0) {
      return [...new Set(matched)];
    }

    return trustedDocument.fragments.slice(0, 1).map((fragment) => fragment.id);
  }

  private buildTrustedDocumentArtifactUrl(trustedDocumentId: string, artifactId: string) {
    const port = process.env.PORT ?? '3000';
    return `http://localhost:${port}/api/trusted-documents/${trustedDocumentId}/artifacts/${artifactId}`;
  }

  private injectArtifactMarkdownIntoNormalizedContent(
    content: string,
    trustedDocumentId: string,
    artifacts: Map<string, TrustedDocumentWithFragments['artifacts'][number]>,
  ) {
    return content.replace(/^>\s*附件引用：(.+)$/gm, (_match, refsRaw: string) => {
      const refs = refsRaw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

      return refs
        .map((artifactId) => {
          const artifact = artifacts.get(artifactId);
          if (!artifact) {
            return `> 附件：${artifactId}`;
          }
          return `![${artifact.interpretationText ?? artifact.description ?? artifactId}](${this.buildTrustedDocumentArtifactUrl(trustedDocumentId, artifactId)})`;
        })
        .join('\n\n');
    });
  }

  private normalizeSourceHeadingKey(value: string | null) {
    return value?.replace(/\s+/g, ' ').trim().toLowerCase() || null;
  }

  private computeNewEntryPlacement(input: {
    candidate: NewEntryRewriteCandidate;
    trustedDocument: TrustedDocumentWithFragments;
    existingEntries: EntryPlacementContext[];
    plannedNode: PlannedEntryNode | null;
    createdEntryIdsByNodeId: Map<string, string>;
  }) {
    if (input.plannedNode?.parentEntryId) {
      const siblingOrderIndices = input.existingEntries
        .filter((entry) => (entry.parentEntryId ?? null) === input.plannedNode!.parentEntryId)
        .map((entry) => entry.orderIndex);

      return {
        parentEntryId: input.plannedNode.parentEntryId,
        orderIndex:
          siblingOrderIndices.length > 0
            ? Math.max(...siblingOrderIndices) + 1
            : input.plannedNode.orderIndex,
      };
    }

    if (input.plannedNode?.parentNodeId) {
      const createdParentEntryId =
        input.createdEntryIdsByNodeId.get(input.plannedNode.parentNodeId) ?? null;
      if (createdParentEntryId) {
        const siblingOrderIndices = input.existingEntries
          .filter((entry) => (entry.parentEntryId ?? null) === createdParentEntryId)
          .map((entry) => entry.orderIndex);

        return {
          parentEntryId: createdParentEntryId,
          orderIndex:
            siblingOrderIndices.length > 0
              ? Math.max(...siblingOrderIndices) + 1
              : input.plannedNode.orderIndex,
        };
      }
    }

    const structuralEntries = input.existingEntries.filter(
      (entry) => entry.entryType === EntryType.FOLDER || entry.entryType === EntryType.SECTION,
    );

    const queryTerms = new Set(
      this.tokenize(
        [
          input.candidate.title,
          input.candidate.summary,
          input.trustedDocument.title,
        ]
          .filter(Boolean)
          .join('\n'),
      ),
    );

    let bestParentId: string | null = null;
    let bestScore = 0;

    for (const entry of structuralEntries) {
      const title =
        entry.latestApprovedTitleRevision?.title ?? entry.titleRevisions[0]?.title ?? '';
      const score = this.scorePlacementCandidate(
        [title, entry.content ?? ''].filter(Boolean).join('\n'),
        queryTerms,
      );

      if (score > bestScore) {
        bestParentId = entry.id;
        bestScore = score;
      }
    }

    const parentEntryId = bestScore >= 2 ? bestParentId : null;
    const siblingOrderIndices = input.existingEntries
      .filter((entry) => (entry.parentEntryId ?? null) === parentEntryId)
      .map((entry) => entry.orderIndex);

    const orderIndex =
      siblingOrderIndices.length > 0 ? Math.max(...siblingOrderIndices) + 1 : 0;

    return {
      parentEntryId,
      orderIndex,
    };
  }

  private scorePlacementCandidate(content: string, terms: Set<string>) {
    const normalized = content.toLowerCase();
    let score = 0;

    for (const term of terms) {
      if (!term) {
        continue;
      }

      if (normalized.includes(term)) {
        score += term.length >= 4 ? 3 : 1;
      }
    }

    return score;
  }

  private async applyEntryUpdateCandidate(input: {
    jobId: string;
    jobBookId: string;
    triggeredById: string;
    entry: EntryWithReviewContext;
    candidate: EntryUpdateRewriteCandidate;
    trustedDocuments: TrustedDocumentWithFragments[];
  }) {
    const fragmentMap = new Map(
      input.trustedDocuments.flatMap((document) =>
        document.fragments.map((fragment) => [fragment.id, fragment] as const),
      ),
    );

    const blockMap = new Map(
      input.entry.paragraphBlocks.map((block) => [block.id, block] as const),
    );

    return this.prisma.$transaction(async (tx) => {
      const paragraphVersionIds: string[] = [];
      let nextOrderIndex =
        input.entry.paragraphBlocks.reduce(
          (max, block) => Math.max(max, block.orderIndex),
          -1,
        ) + 1;

      for (const paragraph of input.candidate.paragraphs) {
        const fragmentIds = paragraph.fragmentIds.filter((fragmentId) =>
          fragmentMap.has(fragmentId),
        );

        if (!fragmentIds.length) {
          continue;
        }

        if (paragraph.mode === 'rewrite' && paragraph.targetBlockId) {
          const targetBlock = blockMap.get(paragraph.targetBlockId);
          const previousVersion = targetBlock?.latestApprovedVersion;

          if (targetBlock && previousVersion) {
            const paragraphVersion = await tx.paragraphVersion.create({
              data: {
                paragraphBlockId: targetBlock.id,
                content: paragraph.content,
                status: RevisionStatus.PENDING_REVIEW,
                changeType: ParagraphChangeType.REWRITE,
                createdById: input.triggeredById,
                sourceRewriteJobId: input.jobId,
                previousVersionId: previousVersion.id,
              },
            });

            for (const inheritedBinding of previousVersion.evidenceBindings) {
              await tx.paragraphEvidenceBinding.create({
                data: {
                  paragraphVersionId: paragraphVersion.id,
                  evidenceSetId: inheritedBinding.evidenceSetId,
                  bindingType: EvidenceBindingType.INHERITED,
                },
              });
            }

            const newEvidenceSetId = await this.createEvidenceSet(tx, {
              createdById: input.triggeredById,
              name: `${this.getEntryTitle(input.entry)} Update Evidence`,
              explanation: paragraph.explanation,
              fragmentIds,
            });

            await tx.paragraphEvidenceBinding.create({
              data: {
                paragraphVersionId: paragraphVersion.id,
                evidenceSetId: newEvidenceSetId,
                bindingType:
                  previousVersion.evidenceBindings.length > 0
                    ? EvidenceBindingType.MIXED
                    : EvidenceBindingType.NEW,
              },
            });

            await tx.reviewTask.create({
              data: {
                bookId: input.jobBookId,
                targetType: ReviewTargetType.PARAGRAPH_VERSION,
                targetId: paragraphVersion.id,
                status: ReviewTaskStatus.PENDING,
                createdById: input.triggeredById,
                sourceRewriteJobId: input.jobId,
              },
            });

            paragraphVersionIds.push(paragraphVersion.id);
            continue;
          }
        }

        const paragraphBlock = await tx.paragraphBlock.create({
          data: {
            entryId: input.entry.id,
            blockType: ParagraphBlockType.CONTENT,
            status: ParagraphBlockStatus.ACTIVE,
            orderIndex: nextOrderIndex,
            createdById: input.triggeredById,
          },
        });
        nextOrderIndex += 1;

        const paragraphVersion = await tx.paragraphVersion.create({
          data: {
            paragraphBlockId: paragraphBlock.id,
            content: paragraph.content,
            status: RevisionStatus.PENDING_REVIEW,
            changeType: ParagraphChangeType.INSERT,
            createdById: input.triggeredById,
            sourceRewriteJobId: input.jobId,
          },
        });

        const evidenceSetId = await this.createEvidenceSet(tx, {
          createdById: input.triggeredById,
          name: `${this.getEntryTitle(input.entry)} Evidence`,
          explanation: paragraph.explanation,
          fragmentIds,
        });

        await tx.paragraphEvidenceBinding.create({
          data: {
            paragraphVersionId: paragraphVersion.id,
            evidenceSetId,
            bindingType: EvidenceBindingType.NEW,
          },
        });

        await tx.reviewTask.create({
          data: {
            bookId: input.jobBookId,
            targetType: ReviewTargetType.PARAGRAPH_VERSION,
            targetId: paragraphVersion.id,
            status: ReviewTaskStatus.PENDING,
            createdById: input.triggeredById,
            sourceRewriteJobId: input.jobId,
          },
        });

        paragraphVersionIds.push(paragraphVersion.id);
      }

      return paragraphVersionIds;
    });
  }

  private async createEvidenceSet(
    tx: Prisma.TransactionClient,
    input: {
      createdById: string;
      name: string;
      explanation: string;
      fragmentIds: string[];
    },
  ) {
    const uniqueFragmentIds = [...new Set(input.fragmentIds.filter(Boolean))];

    const evidenceSet = await tx.evidenceSet.create({
      data: {
        name: input.name,
        explanation: input.explanation,
        confidence: '0.9000',
        createdById: input.createdById,
      },
    });

    for (const [orderIndex, fragmentId] of uniqueFragmentIds.entries()) {
      await tx.evidenceSetFragment.create({
        data: {
          evidenceSetId: evidenceSet.id,
          trustedDocumentFragmentId: fragmentId,
          orderIndex,
        },
      });
    }

    return evidenceSet.id;
  }

  private buildDevNewEntryCandidate(
    trustedDocument: TrustedDocumentWithFragments,
    planItem?: EntryPlanItem,
  ): NewEntryRewriteCandidate {
    const selectedFragments = planItem
      ? trustedDocument.fragments.filter((fragment) => planItem.fragmentIds.includes(fragment.id))
      : trustedDocument.fragments;

    return {
      title: planItem?.title ?? trustedDocument.title,
      summary:
        planItem?.summary ?? `从可信文档《${trustedDocument.title}》生成的候选词条。`,
      paragraphs: selectedFragments.slice(0, 6).map((fragment) => ({
        content: this.composeParagraphContent(fragment.content),
        fragmentIds: [fragment.id],
        explanation: 'Generated by dev rewrite flow from trusted document fragment.',
      })),
    };
  }

  private buildSourcePreservingNewEntryCandidate(
    trustedDocument: TrustedDocumentWithFragments,
    planItem?: EntryPlanItem,
  ): NewEntryRewriteCandidate {
    const selectedFragments = planItem
      ? trustedDocument.fragments.filter((fragment) => planItem.fragmentIds.includes(fragment.id))
      : trustedDocument.fragments;

    return {
      title: planItem?.title ?? trustedDocument.title,
      summary: planItem?.summary ?? `${trustedDocument.title}原文整理。`,
      paragraphs: selectedFragments.slice(0, 10).map((fragment) => ({
        content: this.composeSourcePreservingParagraphContent(fragment.content),
        fragmentIds: [fragment.id],
        explanation: 'Generated by source-preserving rewrite flow from trusted document fragment.',
      })),
    };
  }

  private buildDevEntryUpdateCandidate(
    entry: EntryWithReviewContext,
    fragments: Array<{ id: string; content: string }>,
  ): EntryUpdateRewriteCandidate {
    const targetBlock = entry.paragraphBlocks.find((block) => block.latestApprovedVersion);
    const fragment = fragments[0];

    if (!fragment) {
      return {
        changeSummary: `词条《${this.getEntryTitle(entry)}》没有命中新证据。`,
        paragraphs: [],
      };
    }

    if (targetBlock?.latestApprovedVersion) {
      return {
        changeSummary: `为词条《${this.getEntryTitle(entry)}》生成 1 条开发态改写候选。`,
        paragraphs: [
          {
            mode: 'rewrite',
            targetBlockId: targetBlock.id,
            content: `${targetBlock.latestApprovedVersion.content}\n\n补充说明：${this.composeParagraphContent(
              fragment.content,
            )}`,
            fragmentIds: [fragment.id],
            explanation: 'Generated by dev rewrite flow using the first relevant trusted fragment.',
          },
        ],
      };
    }

    return {
      changeSummary: `为词条《${this.getEntryTitle(entry)}》生成 1 条开发态新增段落。`,
      paragraphs: [
        {
          mode: 'insert',
          targetBlockId: null,
          content: this.composeParagraphContent(fragment.content),
          fragmentIds: [fragment.id],
          explanation: 'Generated by dev rewrite flow using the first relevant trusted fragment.',
        },
      ],
    };
  }

  private getEntryTitle(entry: EntryWithReviewContext) {
    return entry.latestApprovedTitleRevision?.title ?? entry.slug ?? 'Untitled Entry';
  }

  private composeParagraphContent(fragmentContent: string) {
    const normalized = fragmentContent.trim().replace(/\s+/g, ' ');
    return normalized;
  }

  private composeSourcePreservingParagraphContent(fragmentContent: string) {
    return fragmentContent
      .trim()
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n');
  }

  private toStringArray(value: Prisma.JsonValue | null | undefined) {
    if (!Array.isArray(value)) {
      return undefined;
    }

    const items = value
      .map((item) => (typeof item === 'string' ? item.trim() : null))
      .filter((item): item is string => Boolean(item));

    return items.length ? items : undefined;
  }

  private buildEntryPlanFallback(
    trustedDocument: TrustedDocumentWithFragments,
  ): EntryPlanItem[] {
    const items: EntryPlanItem[] = [];
    const chunkSize = trustedDocument.fragments.length >= 10 ? 3 : 2;

    for (let index = 0; index < trustedDocument.fragments.length; index += chunkSize) {
      const chunk = trustedDocument.fragments.slice(index, index + chunkSize);
      const bestHeading =
        chunk
          .map((fragment) => this.toStringArray(fragment.headingPath)?.slice(-1)[0] ?? null)
          .find((value): value is string => Boolean(value && !/^page\s*\d+$/i.test(value))) ??
        null;
      const title = bestHeading
        ? `${trustedDocument.title}：${bestHeading}`
        : `${trustedDocument.title} · 主题 ${Math.floor(index / chunkSize) + 1}`;

      items.push({
        title,
        summary: `${title}相关内容整理。`,
        fragmentIds: chunk.map((fragment) => fragment.id),
        suggestedParentTitle: null,
      });
    }

    return items;
  }

  private buildPlannedEntryRewriteQuery(
    trustedDocumentTitle: string,
    planItem: EntryPlanItem,
  ) {
    return [trustedDocumentTitle, planItem.title, planItem.summary]
      .filter(Boolean)
      .join('\n');
  }

  private buildEntrySlug(input: string, uniqueId: string) {
    const base = input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 240);

    const suffix = uniqueId.replace(/-/g, '').slice(0, 12);
    return base ? `${base}-${suffix}` : `entry-${suffix}`;
  }

  private getTrustedDocumentArtifacts(
    trustedDocument: TrustedDocumentWithFragments,
  ): TrustedDocumentArtifactSummary[] {
    return trustedDocument.artifacts.map((artifact) => ({
      id: artifact.artifactKey,
      type: artifact.artifactType,
      description: artifact.interpretationText ?? artifact.description ?? null,
    }));
  }

  private getTrustedDocumentArtifactsFromRelevantFragments(
    trustedDocuments: TrustedDocumentWithFragments[],
    fragmentIds: string[],
  ): TrustedDocumentArtifactSummary[] {
    const fragmentIdSet = new Set(fragmentIds);
    const matchedArtifactIds = new Set<string>();
    const artifactSummaries = new Map<string, TrustedDocumentArtifactSummary>();

    for (const trustedDocument of trustedDocuments) {
      for (const fragment of trustedDocument.fragments) {
        if (!fragmentIdSet.has(fragment.id)) {
          continue;
        }

        for (const artifactId of this.toStringArray(fragment.artifactRefs) ?? []) {
          matchedArtifactIds.add(artifactId);
        }
      }

      for (const artifact of this.getTrustedDocumentArtifacts(trustedDocument)) {
        if (matchedArtifactIds.has(artifact.id)) {
          artifactSummaries.set(artifact.id, artifact);
        }
      }
    }

    return [...artifactSummaries.values()];
  }

  private async appendImageBlocksForEntry(
    tx: Prisma.TransactionClient,
    input: {
      entryId: string;
      bookId: string;
      jobId: string;
      triggeredById: string;
      entryTitle: string;
      entrySummary: string;
      trustedDocument: TrustedDocumentWithFragments;
      fragmentMap: Map<string, TrustedDocumentWithFragments['fragments'][number]>;
      contentBlocks: CreatedContentBlock[];
      paragraphs: NewEntryRewriteCandidate['paragraphs'];
      nextOrderIndex: number;
      usedImageArtifactIds?: Set<string>;
      contentMode?: RewriteContentMode;
    },
  ) {
    const imageArtifacts = input.trustedDocument.artifacts
      .filter((artifact) => artifact.artifactType === 'image')
      .filter((artifact) => this.isRenderableImageArtifact(artifact))
      .map((artifact) => ({
        id: artifact.artifactKey,
        type: artifact.artifactType,
        description: artifact.interpretationText ?? artifact.description ?? undefined,
        uri: artifact.uri,
        interpretationStatus: artifact.interpretationStatus,
      }));

    if (!imageArtifacts.length) {
      return [];
    }

    const entryThemeTerms = new Set(
      this.tokenize(
        [
          input.entryTitle,
          input.entrySummary,
          ...input.paragraphs.map((paragraph) => paragraph.content),
        ]
          .filter(Boolean)
          .join('\n'),
      ),
    );
    const paragraphFragmentIdSet = new Set(
      input.paragraphs.flatMap((paragraph) => paragraph.fragmentIds),
    );

    const candidateArtifacts = imageArtifacts
      .filter((artifact) => !input.usedImageArtifactIds?.has(artifact.id))
      .map((artifact) => {
        const supportingFragmentIds = [...input.fragmentMap.values()]
          .filter((fragment) =>
            (this.toStringArray(fragment.artifactRefs) ?? []).includes(artifact.id),
          )
          .map((fragment) => fragment.id)
          .slice(0, 6);
        const artifactText = artifact.description ?? '';
        const topicScore = this.scorePlacementCandidate(artifactText, entryThemeTerms);
        const referenceScore = supportingFragmentIds.some((fragmentId) =>
          paragraphFragmentIdSet.has(fragmentId),
        )
          ? 10
          : 0;
        const anchor = this.selectBestImageAnchorBlock({
          artifactText,
          supportingFragmentIds,
          contentBlocks: input.contentBlocks,
        });

        return {
          ...artifact,
          supportingFragmentIds,
          score:
            topicScore +
            referenceScore +
            anchor.score +
            (artifact.interpretationStatus === JobStatus.COMPLETED ? 3 : 0),
          anchorBlockId: anchor.blockId,
        };
      });

    const selectedArtifacts =
      input.contentMode === 'source_preserving'
        ? candidateArtifacts
            .sort((left, right) => {
              const leftIndex = imageArtifacts.findIndex((item) => item.id === left.id);
              const rightIndex = imageArtifacts.findIndex((item) => item.id === right.id);
              return leftIndex - rightIndex;
            })
        : candidateArtifacts
            .sort((left, right) => right.score - left.score)
            .slice(0, Math.min(2, imageArtifacts.length));

    if (!selectedArtifacts.length) {
      return [];
    }

    const imageParagraphVersionIds: string[] = [];
    const imageInsertionTargets: Array<{ blockId: string; anchorBlockId: string | null }> = [];

    for (const artifact of selectedArtifacts) {
      const supportingFragmentIds = [...artifact.supportingFragmentIds];
      if (!supportingFragmentIds.length) {
        const fallbackSupportingFragmentIds = input.paragraphs
          .flatMap((paragraph) => paragraph.fragmentIds)
          .slice(0, 6);
        if (!fallbackSupportingFragmentIds.length) {
          continue;
        }
        supportingFragmentIds.push(...fallbackSupportingFragmentIds);
      }

      input.usedImageArtifactIds?.add(artifact.id);

      const paragraphBlock = await tx.paragraphBlock.create({
        data: {
          entryId: input.entryId,
          blockType: ParagraphBlockType.IMAGE,
          status: ParagraphBlockStatus.ACTIVE,
          orderIndex: input.nextOrderIndex,
          createdById: input.triggeredById,
        },
      });
      input.nextOrderIndex += 1;
      imageInsertionTargets.push({
        blockId: paragraphBlock.id,
        anchorBlockId: artifact.anchorBlockId,
      });

      const paragraphVersion = await tx.paragraphVersion.create({
        data: {
          paragraphBlockId: paragraphBlock.id,
          content: JSON.stringify({
            trustedDocumentId: input.trustedDocument.id,
            artifactId: artifact.id,
            alt: artifact.description ?? 'Document image',
            caption: artifact.description ?? null,
          }),
          status: RevisionStatus.PENDING_REVIEW,
          changeType: ParagraphChangeType.INSERT,
          createdById: input.triggeredById,
          sourceRewriteJobId: input.jobId,
        },
      });

      const evidenceSetId = await this.createEvidenceSet(tx, {
        createdById: input.triggeredById,
        name: `${input.trustedDocument.title} Image Evidence`,
        explanation: `引用原始文档图片：${artifact.description ?? artifact.id}`,
        fragmentIds: supportingFragmentIds,
      });

      await tx.paragraphEvidenceBinding.create({
        data: {
          paragraphVersionId: paragraphVersion.id,
          evidenceSetId,
          bindingType: EvidenceBindingType.NEW,
        },
      });

      await tx.reviewTask.create({
        data: {
          bookId: input.bookId,
          targetType: ReviewTargetType.PARAGRAPH_VERSION,
          targetId: paragraphVersion.id,
          status: ReviewTaskStatus.PENDING,
          createdById: input.triggeredById,
          sourceRewriteJobId: input.jobId,
        },
      });

      imageParagraphVersionIds.push(paragraphVersion.id);
    }

    if (imageInsertionTargets.length) {
      await this.reorderEntryBlocksWithImages(tx, {
        contentBlocks: input.contentBlocks,
        imageInsertionTargets,
      });
    }

    return imageParagraphVersionIds;
  }

  private selectBestImageAnchorBlock(input: {
    artifactText: string;
    supportingFragmentIds: string[];
    contentBlocks: CreatedContentBlock[];
  }) {
    const artifactTerms = new Set(this.tokenize(input.artifactText));
    const supportingFragmentIdSet = new Set(input.supportingFragmentIds);
    let bestBlockId: string | null = input.contentBlocks[0]?.blockId ?? null;
    let bestScore = 0;

    for (const block of input.contentBlocks) {
      const sharedFragmentScore = block.fragmentIds.filter((fragmentId) =>
        supportingFragmentIdSet.has(fragmentId),
      ).length * 12;
      const semanticScore = artifactTerms.size
        ? this.scorePlacementCandidate(block.content, artifactTerms)
        : 0;
      const score = sharedFragmentScore + semanticScore;

      if (score > bestScore) {
        bestScore = score;
        bestBlockId = block.blockId;
      }
    }

    return {
      blockId: bestBlockId,
      score: bestScore,
    };
  }

  private async reorderEntryBlocksWithImages(
    tx: Prisma.TransactionClient,
    input: {
      contentBlocks: CreatedContentBlock[];
      imageInsertionTargets: Array<{ blockId: string; anchorBlockId: string | null }>;
    },
  ) {
    const imageBlocksByAnchor = new Map<string, string[]>();
    const unanchoredImageBlockIds: string[] = [];

    for (const target of input.imageInsertionTargets) {
      if (!target.anchorBlockId) {
        unanchoredImageBlockIds.push(target.blockId);
        continue;
      }

      const current = imageBlocksByAnchor.get(target.anchorBlockId) ?? [];
      current.push(target.blockId);
      imageBlocksByAnchor.set(target.anchorBlockId, current);
    }

    const orderedBlockIds: string[] = [];
    for (const block of input.contentBlocks.sort((left, right) => left.orderIndex - right.orderIndex)) {
      orderedBlockIds.push(block.blockId);
      orderedBlockIds.push(...(imageBlocksByAnchor.get(block.blockId) ?? []));
    }
    orderedBlockIds.push(...unanchoredImageBlockIds);

    for (const [orderIndex, blockId] of orderedBlockIds.entries()) {
      await tx.paragraphBlock.update({
        where: { id: blockId },
        data: { orderIndex },
      });
    }
  }

  private isRenderableImageArtifact(
    item:
      | Record<string, unknown>
      | {
          uri: string;
          metadataJson: Prisma.JsonValue | null;
        },
  ) {
    const uri = typeof item.uri === 'string' ? item.uri : null;
    const rawMetadata =
      'metadataJson' in item
        ? item.metadataJson
        : 'metadata' in item
          ? item.metadata
          : null;
    const metadata =
      rawMetadata && typeof rawMetadata === 'object' && !Array.isArray(rawMetadata)
        ? (rawMetadata as Record<string, unknown>)
        : null;
    const originalFilename =
      metadata && typeof metadata.originalFilename === 'string'
        ? metadata.originalFilename
        : null;

    const uriExtension = uri ? extname(uri).toLowerCase() : '';
    const originalExtension = originalFilename
      ? extname(originalFilename).toLowerCase()
      : '';
    const extension = uriExtension || originalExtension;

    return ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg'].includes(
      extension,
    );
  }
}
