import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { JobStatus, Prisma } from '@prisma/client';
import OpenAI from 'openai';
import { extname } from 'node:path';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { JobQueueService } from '../job-queue/job-queue.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { RuntimeModelSettingsService } from '../settings/runtime-model-settings.service';

type NormalizedArtifactInput = {
  id: string;
  type: string;
  uri: string;
  description?: string | null;
  metadata?: Prisma.InputJsonValue | null;
};

@Injectable()
export class ArtifactJobService {
  private readonly logger = new Logger(ArtifactJobService.name);
  private readonly timeoutMs = Number(process.env.ARTIFACT_INTERPRETATION_TIMEOUT_MS ?? 45000);
  private readonly maxImageDimension = Number(process.env.ARTIFACT_IMAGE_MAX_DIMENSION ?? 500);
  private readonly minImageDimension = Number(process.env.ARTIFACT_IMAGE_MIN_DIMENSION ?? 14);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobQueueService: JobQueueService,
    private readonly runtimeModelSettingsService: RuntimeModelSettingsService,
  ) {}

  async syncArtifactsForTrustedDocument(
    trustedDocumentId: string,
    artifacts: NormalizedArtifactInput[],
    triggeredById: string,
    options?: { enqueue?: boolean },
  ) {
    const normalizedArtifacts = artifacts
      .filter((artifact) => artifact?.id && artifact?.type && artifact?.uri)
      .map((artifact) => ({
        artifactKey: artifact.id,
        artifactType: artifact.type,
        uri: artifact.uri,
        description: artifact.description ?? null,
        metadataJson: artifact.metadata ?? null,
      }));

    const artifactIdsNeedingInterpretation = await this.prisma.$transaction(async (tx) => {
      const existingArtifacts = await tx.trustedDocumentArtifact.findMany({
        where: { trustedDocumentId },
      });
      const existingByKey = new Map(
        existingArtifacts.map((artifact) => [artifact.artifactKey, artifact]),
      );
      const desiredKeys = normalizedArtifacts.map((artifact) => artifact.artifactKey);

      await tx.trustedDocumentArtifact.deleteMany({
        where: {
          trustedDocumentId,
          artifactKey: {
            notIn: desiredKeys.length ? desiredKeys : ['__none__'],
          },
        },
      });

      const needsInterpretationArtifactIds: string[] = [];

      for (const artifact of normalizedArtifacts) {
        const existing = existingByKey.get(artifact.artifactKey);
        const requiresInterpretation = this.requiresInterpretation(artifact.artifactType);
        const changed =
          !existing ||
          existing.uri !== artifact.uri ||
          existing.description !== artifact.description ||
          JSON.stringify(existing.metadataJson ?? null) !==
            JSON.stringify(artifact.metadataJson ?? null);

        const record = await tx.trustedDocumentArtifact.upsert({
          where: {
            trustedDocumentId_artifactKey: {
              trustedDocumentId,
              artifactKey: artifact.artifactKey,
            },
          },
          create: {
            trustedDocumentId,
            artifactKey: artifact.artifactKey,
            artifactType: artifact.artifactType,
            uri: artifact.uri,
            description: artifact.description,
            metadataJson: this.toNullableJsonInput(artifact.metadataJson),
            interpretationStatus: requiresInterpretation ? JobStatus.PENDING : JobStatus.COMPLETED,
            interpretationText: requiresInterpretation
              ? null
              : artifact.description ?? `${artifact.artifactType} artifact`,
            interpretationJson: requiresInterpretation
              ? undefined
              : {
                  source: 'artifact_sync',
                  usedFallback: true,
                },
            interpretedAt: requiresInterpretation ? null : new Date(),
          },
          update: {
            artifactType: artifact.artifactType,
            uri: artifact.uri,
            description: artifact.description,
            metadataJson: this.toNullableJsonInput(artifact.metadataJson),
            interpretationStatus:
              requiresInterpretation && changed
                ? JobStatus.PENDING
                : requiresInterpretation
                  ? existing?.interpretationStatus ?? JobStatus.PENDING
                  : JobStatus.COMPLETED,
            interpretationText:
              requiresInterpretation && changed
                ? null
                : requiresInterpretation
                  ? existing?.interpretationText ?? null
                  : artifact.description ?? `${artifact.artifactType} artifact`,
            interpretationJson:
              requiresInterpretation && changed
                ? undefined
                : requiresInterpretation
                  ? this.toNullableJsonInput(existing?.interpretationJson ?? undefined)
                  : {
                      source: 'artifact_sync',
                      usedFallback: true,
                    },
            interpretedAt:
              requiresInterpretation && changed
                ? null
                : requiresInterpretation
                  ? existing?.interpretedAt ?? null
                  : new Date(),
          },
          select: {
            id: true,
            interpretationStatus: true,
            interpretationText: true,
          },
        });

        if (
          requiresInterpretation &&
          (changed || !record.interpretationText || record.interpretationStatus === JobStatus.FAILED)
        ) {
          needsInterpretationArtifactIds.push(record.id);
        }
      }

      return needsInterpretationArtifactIds;
    });

    const jobs = [];
    for (const artifactId of artifactIdsNeedingInterpretation) {
      const job = await this.prisma.artifactInterpretationJob.create({
        data: {
          trustedDocumentId,
          artifactId,
          triggeredById,
          status: JobStatus.PENDING,
        },
      });
      jobs.push(job);
      if (options?.enqueue !== false) {
        await this.jobQueueService.enqueueArtifactInterpretationJob(job.id);
      }
    }

    return jobs;
  }

  async processArtifactInterpretationsForTrustedDocument(
    trustedDocumentId: string,
    artifacts: NormalizedArtifactInput[],
    triggeredById: string,
  ) {
    const jobs = await this.syncArtifactsForTrustedDocument(
      trustedDocumentId,
      artifacts,
      triggeredById,
      { enqueue: false },
    );

    for (const job of jobs) {
      await this.runArtifactInterpretationJob(job.id);
    }

    return jobs;
  }

  async enqueuePendingArtifactJobsForTrustedDocument(
    trustedDocumentId: string,
    triggeredById: string,
  ) {
    const artifacts = await this.prisma.trustedDocumentArtifact.findMany({
      where: {
        trustedDocumentId,
        artifactType: {
          in: ['image', 'audio', 'video'],
        },
      },
      select: {
        id: true,
        interpretationStatus: true,
        interpretationText: true,
      },
    });

    const jobs = [];
    for (const artifact of artifacts) {
      if (
        artifact.interpretationStatus === JobStatus.COMPLETED &&
        artifact.interpretationText
      ) {
        continue;
      }

      const job = await this.prisma.artifactInterpretationJob.create({
        data: {
          trustedDocumentId,
          artifactId: artifact.id,
          triggeredById,
          status: JobStatus.PENDING,
        },
      });
      jobs.push(job);
      await this.jobQueueService.enqueueArtifactInterpretationJob(job.id);
    }

    return { count: jobs.length, items: jobs };
  }

  async listArtifactInterpretationJobs(query: PaginationQueryDto) {
    const skip = (query.page - 1) * query.pageSize;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.artifactInterpretationJob.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
        include: {
          trustedDocument: {
            select: { id: true, title: true },
          },
          artifact: {
            select: {
              id: true,
              artifactKey: true,
              artifactType: true,
              description: true,
            },
          },
        },
      }),
      this.prisma.artifactInterpretationJob.count(),
    ]);

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getArtifactInterpretationJob(id: string) {
    const job = await this.prisma.artifactInterpretationJob.findUnique({
      where: { id },
      include: {
        trustedDocument: {
          select: { id: true, title: true },
        },
        artifact: true,
      },
    });

    if (!job) {
      throw new NotFoundException(`Artifact interpretation job ${id} not found`);
    }

    return job;
  }

  async enqueueArtifactInterpretationJob(id: string) {
    const job = await this.getArtifactInterpretationJob(id);
    await this.prisma.artifactInterpretationJob.update({
      where: { id },
      data: {
        status: JobStatus.PENDING,
        error: null,
        startedAt: null,
        finishedAt: null,
      },
    });
    await this.jobQueueService.enqueueArtifactInterpretationJob(job.id);
    return this.getArtifactInterpretationJob(job.id);
  }

  async runArtifactInterpretationJob(id: string) {
    const job = await this.getArtifactInterpretationJob(id);

    await this.prisma.artifactInterpretationJob.update({
      where: { id },
      data: {
        status: JobStatus.RUNNING,
        error: null,
        startedAt: new Date(),
        finishedAt: null,
      },
    });

    try {
      const result = await this.interpretArtifact(job.artifact);

      await this.prisma.$transaction([
        this.prisma.trustedDocumentArtifact.update({
          where: { id: job.artifactId },
          data: {
            interpretationStatus: JobStatus.COMPLETED,
            interpretationText: result.text,
            interpretationJson: this.toNullableJsonInput(result.payload),
            interpretedAt: new Date(),
          },
        }),
        this.prisma.artifactInterpretationJob.update({
          where: { id },
          data: {
            status: JobStatus.COMPLETED,
            finishedAt: new Date(),
            payload: result.payload,
          },
        }),
      ]);

      return this.getArtifactInterpretationJob(id);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown artifact interpretation error';
      await this.prisma.$transaction([
        this.prisma.trustedDocumentArtifact.update({
          where: { id: job.artifactId },
          data: {
            interpretationStatus: JobStatus.FAILED,
          },
        }),
        this.prisma.artifactInterpretationJob.update({
          where: { id },
          data: {
            status: JobStatus.FAILED,
            error: message,
            finishedAt: new Date(),
          },
        }),
      ]);

      throw error;
    }
  }

  private requiresInterpretation(artifactType: string) {
    return ['image', 'audio', 'video'].includes(artifactType.toLowerCase());
  }

  private async interpretArtifact(
    artifact: {
      id: string;
      artifactType: string;
      uri: string;
      description: string | null;
      metadataJson: Prisma.JsonValue | null;
    },
  ) {
    if (artifact.artifactType === 'audio' || artifact.artifactType === 'video') {
      return this.interpretAudioOrVideoArtifact(artifact);
    }

    if (artifact.artifactType !== 'image') {
      return {
        text: artifact.description ?? `${artifact.artifactType} artifact`,
        payload: {
          provider: null,
          model: null,
          usedFallback: true,
          fallbackReason: 'Unsupported artifact type for interpretation.',
        },
      };
    }

    const config = await this.runtimeModelSettingsService.getActiveModelConfig('image');
    const apiKey = config.apiKey?.trim() || process.env.OPENAI_API_KEY?.trim() || '';

    if (!apiKey) {
      return {
        text: artifact.description ?? '文档图片',
        payload: {
          provider: config.provider,
          model: config.model,
          usedFallback: true,
          fallbackReason: 'Missing API key for image interpretation.',
        },
      };
    }

    if (!['openai', 'doubao'].includes(config.provider)) {
      return {
        text: artifact.description ?? '文档图片',
        payload: {
          provider: config.provider,
          model: config.model,
          usedFallback: true,
          fallbackReason:
            'Current artifact interpretation supports OpenAI-compatible vision providers only.',
        },
      };
    }

    const baseURL = this.getOpenAiCompatibleBaseUrl(config.provider, config.baseUrl);
    const client = new OpenAI({
      apiKey,
      baseURL,
    });

    const imageDataUrl = await this.buildImageDataUrl(artifact.uri);
    const prompt =
      '请用中文描述这张文档图片的关键信息。输出 2 到 5 句，优先提取标题、表格/流程含义、关键数字、操作步骤或界面含义。不要编造看不清的细节。';

    const content = await Promise.race([
      (async () => {
        const completion = await client.chat.completions.create({
          model: config.model?.trim() || 'gpt-4.1-mini',
          messages: [
            {
              role: 'system',
              content: 'You interpret document images for an enterprise knowledge compiler. Respond in Chinese.',
            },
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                {
                  type: 'image_url',
                  image_url: {
                    url: imageDataUrl,
                  },
                },
              ],
            },
          ],
        });

        return completion.choices[0]?.message?.content?.trim() ?? '';
      })(),
      new Promise<string>((_, reject) => {
        const timer = setTimeout(() => {
          clearTimeout(timer);
          reject(
            new Error(
              `Artifact interpretation timed out after ${this.timeoutMs}ms`,
            ),
          );
        }, this.timeoutMs);
      }),
    ]);

    if (!content) {
      return {
        text: artifact.description ?? '文档图片',
        payload: {
          provider: config.provider,
          model: config.model,
          usedFallback: true,
          fallbackReason: 'Empty image interpretation response.',
        },
      };
    }

    return {
      text: content,
      payload: {
        provider: config.provider,
        model: config.model,
        usedFallback: false,
        fallbackReason: null,
      },
    };
  }

  private async buildImageDataUrl(uri: string) {
    const buffer = await readFile(uri);
    const extension = extname(uri).toLowerCase();
    const mime =
      extension === '.png'
        ? 'image/png'
        : extension === '.jpg' || extension === '.jpeg'
          ? 'image/jpeg'
          : extension === '.gif'
            ? 'image/gif'
            : extension === '.webp'
              ? 'image/webp'
              : extension === '.bmp'
                ? 'image/bmp'
                : extension === '.svg'
                  ? 'image/svg+xml'
                  : 'application/octet-stream';

    const resizedBuffer = await this.resizeImageBuffer(buffer, extension);
    return `data:${mime};base64,${resizedBuffer.toString('base64')}`;
  }

  private async resizeImageBuffer(buffer: Buffer, extension: string) {
    if (extension === '.svg') {
      return buffer;
    }

    try {
      const resized = await sharp(buffer)
        .resize({
          width: this.maxImageDimension,
          height: this.maxImageDimension,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .toBuffer({ resolveWithObject: true });

      const width = resized.info.width ?? 0;
      const height = resized.info.height ?? 0;

      if (width >= this.minImageDimension && height >= this.minImageDimension) {
        return resized.data;
      }

      const targetWidth = Math.max(width, this.minImageDimension);
      const targetHeight = Math.max(height, this.minImageDimension);
      const horizontalPadding = Math.max(0, targetWidth - width);
      const verticalPadding = Math.max(0, targetHeight - height);

      return await sharp(resized.data)
        .extend({
          top: Math.floor(verticalPadding / 2),
          bottom: Math.ceil(verticalPadding / 2),
          left: Math.floor(horizontalPadding / 2),
          right: Math.ceil(horizontalPadding / 2),
          background: { r: 255, g: 255, b: 255, alpha: 1 },
        })
        .toBuffer();
    } catch {
      return buffer;
    }
  }

  private async interpretAudioOrVideoArtifact(
    artifact: {
      id: string;
      artifactType: string;
      uri: string;
      description: string | null;
      metadataJson: Prisma.JsonValue | null;
    },
  ) {
    const config = await this.runtimeModelSettingsService.getActiveModelConfig('audio');
    const apiKey = config.apiKey?.trim() || process.env.OPENAI_API_KEY?.trim() || '';

    if (!apiKey) {
      return {
        text: artifact.description ?? `${artifact.artifactType} 资料`,
        payload: {
          provider: config.provider,
          model: config.model,
          usedFallback: true,
          fallbackReason: 'Missing API key for audio/video interpretation.',
        },
      };
    }

    if (!['openai', 'doubao'].includes(config.provider)) {
      return {
        text: artifact.description ?? `${artifact.artifactType} 资料`,
        payload: {
          provider: config.provider,
          model: config.model,
          usedFallback: true,
          fallbackReason:
            'Current audio/video interpretation supports OpenAI-compatible transcription providers only.',
        },
      };
    }

    if (artifact.artifactType === 'video') {
      return {
        text: artifact.description ?? '视频资料，当前版本仅保留为可信多媒体附件，后续可扩展音轨转写与关键帧理解。',
        payload: {
          provider: config.provider,
          model: config.model,
          usedFallback: true,
          fallbackReason: 'Video transcription is not fully implemented in v1.',
        },
      };
    }

    try {
      const baseURL = this.getOpenAiCompatibleBaseUrl(config.provider, config.baseUrl);
      const client = new OpenAI({
        apiKey,
        baseURL,
      });

      const transcript = await Promise.race([
        (async () => {
          const response = await client.audio.transcriptions.create({
            file: await OpenAI.toFile(await readFile(artifact.uri), artifact.uri),
            model: config.model?.trim() || 'gpt-4o-mini-transcribe',
          });
          return typeof response.text === 'string' ? response.text.trim() : '';
        })(),
        new Promise<string>((_, reject) => {
          const timer = setTimeout(() => {
            clearTimeout(timer);
            reject(
              new Error(
                `Artifact interpretation timed out after ${this.timeoutMs}ms`,
              ),
            );
          }, this.timeoutMs);
        }),
      ]);

      if (!transcript) {
        return {
          text: artifact.description ?? '音频资料',
          payload: {
            provider: config.provider,
            model: config.model,
            usedFallback: true,
            fallbackReason: 'Empty transcription response.',
          },
        };
      }

      return {
        text: transcript,
        payload: {
          provider: config.provider,
          model: config.model,
          usedFallback: false,
          fallbackReason: null,
        },
      };
    } catch (error) {
      return {
        text: artifact.description ?? `${artifact.artifactType} 资料`,
        payload: {
          provider: config.provider,
          model: config.model,
          usedFallback: true,
          fallbackReason: error instanceof Error ? error.message : 'Audio/video interpretation failed.',
        },
      };
    }
  }

  private getOpenAiCompatibleBaseUrl(
    provider: 'openai' | 'gemini' | 'deepseek' | 'doubao',
    configuredBaseUrl: string,
  ) {
    const cleaned = configuredBaseUrl.trim().replace(/\/+$/, '');
    switch (provider) {
      case 'openai':
        return cleaned || 'https://api.openai.com/v1';
      case 'deepseek':
        return cleaned.endsWith('/v1')
          ? cleaned
          : `${cleaned || 'https://api.deepseek.com'}/v1`;
      case 'doubao':
        return cleaned.endsWith('/api/v3')
          ? cleaned
          : `${cleaned || 'https://ark.cn-beijing.volces.com'}/api/v3`;
      case 'gemini':
        return cleaned;
    }
  }

  private toNullableJsonInput(value: Prisma.InputJsonValue | Prisma.JsonValue | undefined) {
    if (value === null || typeof value === 'undefined') {
      return undefined;
    }

    return value as Prisma.InputJsonValue;
  }
}
