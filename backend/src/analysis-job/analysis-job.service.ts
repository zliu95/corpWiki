import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  FragmentType,
  JobStatus,
  ParagraphBlockType,
  Prisma,
  SourceAssetStatus,
  TrustedDocumentStatus,
} from '@prisma/client';
import { EmbeddingService } from '../llm/embedding.service';
import { JobQueueService } from '../job-queue/job-queue.service';
import { PrismaService } from '../prisma/prisma.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateAnalysisJobDto } from './dto/create-analysis-job.dto';
import { DocumentParserService } from './document-parser.service';
import { ArtifactJobService } from '../artifact-job/artifact-job.service';

@Injectable()
export class AnalysisJobService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documentParserService: DocumentParserService,
    private readonly embeddingService: EmbeddingService,
    private readonly jobQueueService: JobQueueService,
    private readonly artifactJobService: ArtifactJobService,
  ) {}

  async createAnalysisJob(
    triggeredById: string,
    dto: CreateAnalysisJobDto,
  ) {
    if (!dto.trustedDocumentIds?.length) {
      throw new BadRequestException('trustedDocumentIds is required');
    }

    const job = await this.prisma.analysisJob.create({
      data: {
        triggeredById,
        status: JobStatus.PENDING,
        payload: {
          trustedDocumentIds: dto.trustedDocumentIds ?? null,
        },
      },
    });

    await this.enqueueAnalysisJob(job.id);
    return job;
  }

  async getAnalysisJob(id: string) {
    const job = await this.prisma.analysisJob.findUnique({
      where: { id },
    });

    if (!job) {
      throw new NotFoundException(`Analysis job ${id} not found`);
    }

    return job;
  }

  async listAnalysisJobs(query: PaginationQueryDto) {
    const skip = (query.page - 1) * query.pageSize;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.analysisJob.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
      this.prisma.analysisJob.count(),
    ]);

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async enqueueAnalysisJob(id: string) {
    const job = await this.getAnalysisJob(id);

    await this.prisma.analysisJob.update({
      where: { id: job.id },
      data: {
        status: JobStatus.PENDING,
        error: null,
        startedAt: null,
        finishedAt: null,
      },
    });

    await this.jobQueueService.enqueueAnalysisJob(job.id);
    return this.getAnalysisJob(job.id);
  }

  async runAnalysisJob(id: string) {
    return this.runAnalysisJobInternal(id);
  }

  async runAnalysisJobDev(id: string) {
    return this.runAnalysisJobInternal(id);
  }

  private async runAnalysisJobInternal(id: string) {
    const job = await this.getAnalysisJob(id);

    await this.prisma.analysisJob.update({
      where: { id },
      data: {
        status: JobStatus.RUNNING,
        startedAt: new Date(),
        finishedAt: null,
        error: null,
      },
    });

    try {
      const trustedDocuments = await this.resolveTargetDocuments(job.id);
      const analyzedSummary: Array<{
        trustedDocumentId: string;
        fragmentCount: number;
      }> = [];
      const embeddingRuntime = this.embeddingService.getRuntimeMetadata();

      for (const trustedDocument of trustedDocuments) {
        const parsed = await this.parseTrustedDocument(trustedDocument.id);
        const embeddings = await Promise.all(
          parsed.fragments.map((fragment) =>
            this.embeddingService.embedText(fragment.content),
          ),
        );

        await this.prisma.$transaction(async (tx) => {
          const existingFragments = await tx.trustedDocumentFragment.findMany({
            where: {
              trustedDocumentId: trustedDocument.id,
            },
            select: {
              id: true,
              content: true,
              locatorRef: true,
              headingPath: true,
              artifactRefs: true,
            },
          });
          const normalizedExistingFragments = existingFragments.map((fragment) => ({
            id: fragment.id,
            content: fragment.content,
            locatorRef: fragment.locatorRef,
            headingPath: this.toStringArray(fragment.headingPath),
            artifactRefs: this.toStringArray(fragment.artifactRefs),
          }));

          const impactedEvidenceBindings =
            normalizedExistingFragments.length > 0
              ? await tx.evidenceSetFragment.findMany({
                  where: {
                    trustedDocumentFragmentId: {
                      in: normalizedExistingFragments.map((fragment) => fragment.id),
                    },
                  },
                  orderBy: { orderIndex: 'asc' },
                  select: {
                    evidenceSetId: true,
                    orderIndex: true,
                    trustedDocumentFragmentId: true,
                  },
                })
              : [];

          if (normalizedExistingFragments.length > 0) {
            await tx.evidenceSetFragment.deleteMany({
              where: {
                trustedDocumentFragmentId: {
                  in: normalizedExistingFragments.map((fragment) => fragment.id),
                },
              },
            });
          }

          await tx.trustedDocumentFragment.deleteMany({
            where: {
              trustedDocumentId: trustedDocument.id,
            },
          });

          await tx.trustedDocumentSourceBlock.deleteMany({
            where: {
              trustedDocumentId: trustedDocument.id,
            },
          });

          const createdFragments: Array<{ id: string }> = [];
          if (parsed.fragments.length > 0) {
            for (const [index, fragment] of parsed.fragments.entries()) {
              const createdFragment = await tx.trustedDocumentFragment.create({
                data: {
                  trustedDocumentId: trustedDocument.id,
                  fragmentType: FragmentType.TEXT,
                  sequenceIndex: index,
                  content: fragment.content,
                  summary: fragment.summary,
                  headingPath: fragment.headingPath,
                  locatorRef: fragment.locatorRef,
                  artifactRefs: fragment.artifactRefs,
                  locator: fragment.locator,
                  tokenCount: fragment.tokenCount,
                },
                select: { id: true },
              });
              createdFragments.push(createdFragment);
            }
          }

          if (parsed.sourceBlocks.length > 0) {
            for (const [index, sourceBlock] of parsed.sourceBlocks.entries()) {
              await tx.trustedDocumentSourceBlock.create({
                data: {
                  trustedDocumentId: trustedDocument.id,
                  orderIndex: index,
                  blockType: this.toSourceBlockType(sourceBlock.blockType),
                  contentFormat: sourceBlock.contentFormat,
                  content: sourceBlock.content,
                  summary: sourceBlock.summary,
                  headingPath: sourceBlock.headingPath,
                  locatorRef: sourceBlock.locatorRef,
                  artifactRefs: sourceBlock.artifactRefs,
                  locator: sourceBlock.locator,
                  tokenCount: sourceBlock.tokenCount,
                  metadataJson: sourceBlock.metadata as Prisma.InputJsonValue | undefined,
                },
              });
            }
          }

          await Promise.all(
            createdFragments.map((createdFragment, index) =>
              this.updateFragmentEmbedding(
                tx,
                createdFragment.id,
                embeddings[index] ?? [],
              ),
            ),
          );

          if (impactedEvidenceBindings.length > 0 && createdFragments.length > 0) {
            await this.remapEvidenceSetFragmentsForTrustedDocument(tx, {
              existingFragments: normalizedExistingFragments,
              createdFragments,
              impactedEvidenceBindings,
            });
          }

          if (createdFragments.length > 0) {
            await this.healOrphanEvidenceSetsForTrustedDocument(tx, {
              trustedDocumentId: trustedDocument.id,
            });
          }

          await tx.trustedDocument.update({
            where: { id: trustedDocument.id },
            data: {
              contentText: parsed.text,
              normalizedFormat: parsed.normalizedFormat,
              normalizedContent: parsed.normalizedContent,
              normalizedArtifactsJson: parsed.normalizedArtifacts as Prisma.InputJsonValue,
              normalizationVersion: 'v1',
            },
          });

          await tx.sourceAsset.update({
            where: { id: trustedDocument.sourceAssetId },
            data: {
              status: SourceAssetStatus.PROCESSED,
            },
          });
        });

        await this.artifactJobService.processArtifactInterpretationsForTrustedDocument(
          trustedDocument.id,
          parsed.normalizedArtifacts
            .filter((artifact) => typeof artifact.uri === 'string' && artifact.uri.length > 0)
            .map((artifact) => ({
              id: artifact.id,
              type: artifact.type,
              uri: artifact.uri!,
              description: artifact.description ?? null,
              metadata: (artifact.metadata ?? null) as Prisma.InputJsonValue | null,
            })),
          job.triggeredById,
        );

        const interpretedArtifacts = await this.prisma.trustedDocumentArtifact.findMany({
          where: { trustedDocumentId: trustedDocument.id },
          orderBy: { createdAt: 'asc' },
          select: {
            artifactKey: true,
            artifactType: true,
            interpretationText: true,
            interpretationStatus: true,
          },
        });

        const transcriptArtifacts = interpretedArtifacts.filter((artifact) =>
          ['audio', 'video'].includes(artifact.artifactType.toLowerCase()),
        );

        if (transcriptArtifacts.length > 0) {
          const transcriptContent = transcriptArtifacts
            .map((artifact) =>
              [
                `## ${artifact.artifactType === 'audio' ? '音频转写' : '视频识别'}`,
                artifact.interpretationText ?? `${artifact.artifactType} 识别处理中`,
              ].join('\n\n'),
            )
            .join('\n\n');

          await this.prisma.trustedDocument.update({
            where: { id: trustedDocument.id },
            data: {
              normalizedContent: transcriptContent,
            },
          });
        }

        analyzedSummary.push({
          trustedDocumentId: trustedDocument.id,
          fragmentCount: parsed.fragments.length,
        });
      }

      return this.prisma.analysisJob.update({
        where: { id },
        data: {
          status: JobStatus.COMPLETED,
          finishedAt: new Date(),
          payload: {
            ...(job.payload as Record<string, unknown> | null),
            analyzedTrustedDocumentIds: trustedDocuments.map((doc) => doc.id),
            results: analyzedSummary,
            executionTrace: {
              parser: 'document_parser_v1',
              embeddingProvider: embeddingRuntime.provider,
              embeddingModel: embeddingRuntime.model,
              embeddingFallbackActive: embeddingRuntime.fallbackActive,
              artifactInterpretationMode: 'inline_after_parse',
              artifactInterpretationDocumentCount: trustedDocuments.length,
              trustedDocumentCount: trustedDocuments.length,
            },
          },
        },
      });
    } catch (error) {
      return this.prisma.analysisJob.update({
        where: { id },
        data: {
          status: JobStatus.FAILED,
          finishedAt: new Date(),
          error: error instanceof Error ? error.message : 'Unknown analysis error',
        },
      });
    }
  }

  private async resolveTargetDocuments(jobId: string) {
    const job = await this.prisma.analysisJob.findUnique({
      where: { id: jobId },
    });

    const payload = (job?.payload as { trustedDocumentIds?: string[] } | null) ?? null;
    const trustedDocumentIds = payload?.trustedDocumentIds ?? undefined;

    if (!trustedDocumentIds?.length) {
      return [];
    }

    const where: Prisma.TrustedDocumentWhereInput = {
      id: trustedDocumentIds?.length ? { in: trustedDocumentIds } : undefined,
      status: TrustedDocumentStatus.APPROVED,
      isActive: true,
    };

    return this.prisma.trustedDocument.findMany({
      where,
      orderBy: { createdAt: 'asc' },
    });
  }

  private async parseTrustedDocument(trustedDocumentId: string) {
    const trustedDocument = await this.prisma.trustedDocument.findUnique({
      where: { id: trustedDocumentId },
      include: {
        sourceAsset: true,
      },
    });

    if (!trustedDocument) {
      throw new NotFoundException(`Trusted document ${trustedDocumentId} not found`);
    }

    if (!trustedDocument.sourceAsset.filePath) {
      throw new Error(`Trusted document ${trustedDocumentId} has no readable file path`);
    }

    return this.documentParserService.parseDocument(
      trustedDocument.sourceAsset.filePath,
      trustedDocument.sourceAsset.assetType,
    );
  }

  private async updateFragmentEmbedding(
    tx: Prisma.TransactionClient,
    fragmentId: string,
    embedding: number[],
  ) {
    if (!embedding.length) {
      return;
    }

    const vectorLiteral = `[${embedding.join(',')}]`;

    await tx.$executeRaw`
      UPDATE "trusted_document_fragments"
      SET "embedding" = ${vectorLiteral}::vector
      WHERE "id" = ${fragmentId}::uuid
    `;
  }

  private toSourceBlockType(
    blockType: 'content' | 'image' | 'table' | 'audio' | 'video',
  ): ParagraphBlockType {
    switch (blockType) {
      case 'image':
        return ParagraphBlockType.IMAGE;
      case 'audio':
        return ParagraphBlockType.AUDIO;
      case 'video':
        return ParagraphBlockType.VIDEO;
      default:
        return ParagraphBlockType.CONTENT;
    }
  }

  private async remapEvidenceSetFragmentsForTrustedDocument(
    tx: Prisma.TransactionClient,
    input: {
      existingFragments: Array<{
        id: string;
        content: string;
        locatorRef: string | null;
        headingPath: string[] | null;
        artifactRefs: string[] | null;
      }>;
      createdFragments: Array<{ id: string }>;
      impactedEvidenceBindings: Array<{
        evidenceSetId: string;
        orderIndex: number;
        trustedDocumentFragmentId: string;
      }>;
    },
  ) {
    const createdFragmentRecords = await tx.trustedDocumentFragment.findMany({
      where: {
        id: {
          in: input.createdFragments.map((fragment) => fragment.id),
        },
      },
      select: {
        id: true,
        content: true,
        locatorRef: true,
        headingPath: true,
        artifactRefs: true,
      },
    });
    const normalizedCreatedFragmentRecords = createdFragmentRecords.map((fragment) => ({
      id: fragment.id,
      content: fragment.content,
      locatorRef: fragment.locatorRef,
      headingPath: this.toStringArray(fragment.headingPath),
      artifactRefs: this.toStringArray(fragment.artifactRefs),
    }));

    const oldFragmentsById = new Map(
      input.existingFragments.map((fragment) => [fragment.id, fragment]),
    );

    const remappedRows = new Map<string, { evidenceSetId: string; trustedDocumentFragmentId: string; orderIndex: number }>();
    const usedPerEvidenceSet = new Map<string, Set<string>>();

    for (const binding of input.impactedEvidenceBindings) {
      const oldFragment = oldFragmentsById.get(binding.trustedDocumentFragmentId);
      if (!oldFragment) {
        continue;
      }

      const replacement = this.selectBestReplacementFragment({
        oldFragment,
        newFragments: normalizedCreatedFragmentRecords,
        usedIds: usedPerEvidenceSet.get(binding.evidenceSetId) ?? new Set<string>(),
      });

      if (!replacement) {
        continue;
      }

      if (!usedPerEvidenceSet.has(binding.evidenceSetId)) {
        usedPerEvidenceSet.set(binding.evidenceSetId, new Set<string>());
      }
      usedPerEvidenceSet.get(binding.evidenceSetId)!.add(replacement.id);

      const dedupeKey = `${binding.evidenceSetId}:${replacement.id}`;
      if (!remappedRows.has(dedupeKey)) {
        remappedRows.set(dedupeKey, {
          evidenceSetId: binding.evidenceSetId,
          trustedDocumentFragmentId: replacement.id,
          orderIndex: binding.orderIndex,
        });
      }
    }

    const rows = [...remappedRows.values()].sort(
      (left, right) =>
        left.evidenceSetId.localeCompare(right.evidenceSetId) || left.orderIndex - right.orderIndex,
    );

    for (const row of rows) {
      await tx.evidenceSetFragment.create({
        data: row,
      });
    }
  }

  private selectBestReplacementFragment(input: {
    oldFragment: {
      id: string;
      content: string;
      locatorRef: string | null;
      headingPath: string[] | null;
      artifactRefs: string[] | null;
    };
    newFragments: Array<{
      id: string;
      content: string;
      locatorRef: string | null;
      headingPath: string[] | null;
      artifactRefs: string[] | null;
    }>;
    usedIds: Set<string>;
  }) {
    let best:
      | (typeof input.newFragments)[number]
      | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (const candidate of input.newFragments) {
      const score = this.scoreReplacementFragment(input.oldFragment, candidate) -
        (input.usedIds.has(candidate.id) ? 2 : 0);

      if (score > bestScore) {
        best = candidate;
        bestScore = score;
      }
    }

    return bestScore > 0 ? best : null;
  }

  private scoreReplacementFragment(
    oldFragment: {
      content: string;
      locatorRef: string | null;
      headingPath: string[] | null;
      artifactRefs: string[] | null;
    },
    candidate: {
      content: string;
      locatorRef: string | null;
      headingPath: string[] | null;
      artifactRefs: string[] | null;
    },
  ) {
    let score = 0;

    if (
      oldFragment.locatorRef &&
      candidate.locatorRef &&
      oldFragment.locatorRef === candidate.locatorRef
    ) {
      score += 10;
    }

    const oldHeading = (oldFragment.headingPath ?? []).join(' / ');
    const newHeading = (candidate.headingPath ?? []).join(' / ');
    if (oldHeading && newHeading && oldHeading === newHeading) {
      score += 8;
    }

    const oldArtifacts = new Set(oldFragment.artifactRefs ?? []);
    const newArtifacts = new Set(candidate.artifactRefs ?? []);
    if (oldArtifacts.size > 0 && newArtifacts.size > 0) {
      const sharedArtifacts = [...oldArtifacts].filter((artifactId) =>
        newArtifacts.has(artifactId),
      ).length;
      score += sharedArtifacts * 6;
    }

    score += this.tokenOverlapScore(oldFragment.content, candidate.content);
    return score;
  }

  private tokenOverlapScore(left: string, right: string) {
    const leftTerms = new Set(this.tokenize(left));
    const rightTerms = new Set(this.tokenize(right));

    let shared = 0;
    for (const term of leftTerms) {
      if (rightTerms.has(term)) {
        shared += term.length >= 4 ? 2 : 1;
      }
    }

    return shared;
  }

  private tokenize(text: string) {
    return text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
      .split(/\s+/)
      .map((item) => item.trim())
      .filter((item) => item.length >= 2);
  }

  private toStringArray(value: Prisma.JsonValue | null) {
    if (!Array.isArray(value)) {
      return null;
    }

    const items = value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);

    return items.length ? items : null;
  }

  private async healOrphanEvidenceSetsForTrustedDocument(
    tx: Prisma.TransactionClient,
    input: {
      trustedDocumentId: string;
    },
  ) {
    const orphanBindings = await tx.paragraphEvidenceBinding.findMany({
      where: {
        evidenceSet: {
          fragments: {
            none: {},
          },
        },
        paragraphVersion: {
          sourceRewriteJobId: {
            not: null,
          },
        },
      },
      include: {
        evidenceSet: true,
        paragraphVersion: {
          select: {
            id: true,
            content: true,
            sourceRewriteJobId: true,
          },
        },
      },
    });

    if (!orphanBindings.length) {
      return;
    }

    const rewriteJobIds = [...new Set(
      orphanBindings
        .map((binding) => binding.paragraphVersion.sourceRewriteJobId)
        .filter((id): id is string => Boolean(id)),
    )];

    const rewriteJobs = rewriteJobIds.length
      ? await tx.rewriteJob.findMany({
          where: { id: { in: rewriteJobIds } },
          select: { id: true, payload: true },
        })
      : [];
    const rewriteJobsById = new Map(
      rewriteJobs.map((job) => [job.id, job.payload]),
    );

    const currentFragments = await tx.trustedDocumentFragment.findMany({
      where: { trustedDocumentId: input.trustedDocumentId },
      select: {
        id: true,
        content: true,
        locatorRef: true,
        headingPath: true,
        artifactRefs: true,
      },
      orderBy: [{ sequenceIndex: 'asc' }, { createdAt: 'asc' }],
    });
    const normalizedCurrentFragments = currentFragments.map((fragment) => ({
      id: fragment.id,
      content: fragment.content,
      locatorRef: fragment.locatorRef,
      headingPath: this.toStringArray(fragment.headingPath),
      artifactRefs: this.toStringArray(fragment.artifactRefs),
    }));

    for (const binding of orphanBindings) {
      const payload = binding.paragraphVersion.sourceRewriteJobId
        ? rewriteJobsById.get(binding.paragraphVersion.sourceRewriteJobId) ?? null
        : null;
      const planSource = this.findRewriteDraftForParagraphVersion(
        payload,
        binding.paragraphVersion.id,
      );

      if (!planSource || planSource.trustedDocumentId !== input.trustedDocumentId) {
        continue;
      }

      const preferredFragments = planSource.fragmentIds.length
        ? normalizedCurrentFragments.filter((fragment) =>
            planSource.fragmentIds.includes(fragment.id),
          )
        : [];

      const recovered = preferredFragments.length
        ? preferredFragments
        : normalizedCurrentFragments
            .map((fragment) => ({
              fragment,
              score: this.scoreReplacementFragment(
                {
                  content: binding.paragraphVersion.content,
                  locatorRef: null,
                  headingPath: null,
                  artifactRefs: null,
                },
                fragment,
              ),
            }))
            .sort((left, right) => right.score - left.score)
            .slice(0, 3)
            .filter((item) => item.score > 0)
            .map((item) => item.fragment);

      let orderIndex = 0;
      for (const fragment of recovered) {
        await tx.evidenceSetFragment.create({
          data: {
            evidenceSetId: binding.evidenceSetId,
            trustedDocumentFragmentId: fragment.id,
            orderIndex,
          },
        });
        orderIndex += 1;
      }
    }
  }

  private findRewriteDraftForParagraphVersion(
    payload: unknown,
    paragraphVersionId: string,
  ): {
    trustedDocumentId: string | null;
    fragmentIds: string[];
  } | null {
    const data = (payload ?? {}) as {
      newEntryDrafts?: Array<{
        trustedDocumentId?: string | null;
        paragraphVersionIds?: string[] | null;
        fragmentIds?: string[] | null;
      }>;
    };

    for (const draft of data.newEntryDrafts ?? []) {
      if ((draft.paragraphVersionIds ?? []).includes(paragraphVersionId)) {
        return {
          trustedDocumentId: draft.trustedDocumentId ?? null,
          fragmentIds: (draft.fragmentIds ?? []).filter(Boolean),
        };
      }
    }

    return null;
  }
}
