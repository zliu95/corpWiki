import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Job, Worker } from 'bullmq';
import { AnalysisJobService } from '../analysis-job/analysis-job.service';
import { ArtifactJobService } from '../artifact-job/artifact-job.service';
import { RewriteJobService } from '../rewrite-job/rewrite-job.service';
import {
  ANALYSIS_QUEUE,
  ARTIFACT_INTERPRETATION_QUEUE,
  REWRITE_DRAFTING_QUEUE,
  REWRITE_PLANNING_QUEUE,
  REWRITE_STRUCTURE_QUEUE,
} from './job-queue.constants';
import { createRedisConnection } from './redis-connection';

type JobPayload = {
  jobId: string;
};

@Injectable()
export class JobQueueWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobQueueWorkerService.name);
  private analysisWorker?: Worker<JobPayload, void, string>;
  private artifactInterpretationWorker?: Worker<JobPayload, void, string>;
  private rewritePlanningWorker?: Worker<JobPayload, void, string>;
  private rewriteDraftingWorker?: Worker<JobPayload, void, string>;
  private rewriteStructureWorker?: Worker<JobPayload, void, string>;

  constructor(private readonly moduleRef: ModuleRef) {}

  onModuleInit() {
    this.analysisWorker = new Worker<JobPayload, void, string>(
      ANALYSIS_QUEUE,
      (job) => this.processAnalysisJob(job),
      {
        connection: createRedisConnection(),
        concurrency: 1,
      },
    );

    this.rewritePlanningWorker = new Worker<JobPayload, void, string>(
      REWRITE_PLANNING_QUEUE,
      (job) => this.processRewritePlanningJob(job),
      {
        connection: createRedisConnection(),
        concurrency: 1,
      },
    );

    this.rewriteDraftingWorker = new Worker<JobPayload, void, string>(
      REWRITE_DRAFTING_QUEUE,
      (job) => this.processRewriteDraftingJob(job),
      {
        connection: createRedisConnection(),
        concurrency: 1,
      },
    );

    this.rewriteStructureWorker = new Worker<JobPayload, void, string>(
      REWRITE_STRUCTURE_QUEUE,
      (job) => this.processRewriteStructureJob(job),
      {
        connection: createRedisConnection(),
        concurrency: 1,
      },
    );

    this.artifactInterpretationWorker = new Worker<JobPayload, void, string>(
      ARTIFACT_INTERPRETATION_QUEUE,
      (job) => this.processArtifactInterpretationJob(job),
      {
        connection: createRedisConnection(),
        concurrency: 1,
      },
    );

    this.analysisWorker.on('failed', (job, error) => {
      this.logger.error(
        `Analysis queue job ${job?.data.jobId ?? 'unknown'} failed: ${error.message}`,
      );
    });

    this.rewritePlanningWorker.on('failed', (job, error) => {
      this.logger.error(
        `Rewrite planning queue job ${job?.data.jobId ?? 'unknown'} failed: ${error.message}`,
      );
    });

    this.rewriteDraftingWorker.on('failed', (job, error) => {
      this.logger.error(
        `Rewrite drafting queue job ${job?.data.jobId ?? 'unknown'} failed: ${error.message}`,
      );
    });

    this.rewriteStructureWorker.on('failed', (job, error) => {
      this.logger.error(
        `Rewrite structure queue job ${job?.data.jobId ?? 'unknown'} failed: ${error.message}`,
      );
    });

    this.artifactInterpretationWorker.on('failed', (job, error) => {
      this.logger.error(
        `Artifact interpretation queue job ${job?.data.jobId ?? 'unknown'} failed: ${error.message}`,
      );
    });
  }

  async onModuleDestroy() {
    await Promise.all([
      this.analysisWorker?.close(),
      this.artifactInterpretationWorker?.close(),
      this.rewritePlanningWorker?.close(),
      this.rewriteDraftingWorker?.close(),
      this.rewriteStructureWorker?.close(),
    ]);
  }

  private async processAnalysisJob(job: Job<JobPayload>) {
    const analysisJobService = this.moduleRef.get(AnalysisJobService, {
      strict: false,
    });

    await analysisJobService.runAnalysisJob(job.data.jobId);
  }

  private async processArtifactInterpretationJob(job: Job<JobPayload>) {
    const artifactJobService = this.moduleRef.get(ArtifactJobService, {
      strict: false,
    });

    await artifactJobService.runArtifactInterpretationJob(job.data.jobId);
  }

  private async processRewritePlanningJob(job: Job<JobPayload>) {
    const rewriteJobService = this.moduleRef.get(RewriteJobService, {
      strict: false,
    });

    await rewriteJobService.runRewritePlanningStage(job.data.jobId);
  }

  private async processRewriteDraftingJob(job: Job<JobPayload>) {
    const rewriteJobService = this.moduleRef.get(RewriteJobService, {
      strict: false,
    });

    await rewriteJobService.runRewriteDraftingStage(job.data.jobId);
  }

  private async processRewriteStructureJob(job: Job<JobPayload>) {
    const rewriteJobService = this.moduleRef.get(RewriteJobService, {
      strict: false,
    });

    await rewriteJobService.runRewriteStructureStage(job.data.jobId);
  }
}
