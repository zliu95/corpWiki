import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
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
export class JobQueueService implements OnModuleDestroy {
  private readonly logger = new Logger(JobQueueService.name);
  private readonly analysisQueue = new Queue<JobPayload, void, string>(ANALYSIS_QUEUE, {
    connection: createRedisConnection(),
  });
  private readonly artifactInterpretationQueue = new Queue<JobPayload, void, string>(
    ARTIFACT_INTERPRETATION_QUEUE,
    {
      connection: createRedisConnection(),
    },
  );
  private readonly rewritePlanningQueue = new Queue<JobPayload, void, string>(REWRITE_PLANNING_QUEUE, {
    connection: createRedisConnection(),
  });
  private readonly rewriteDraftingQueue = new Queue<JobPayload, void, string>(REWRITE_DRAFTING_QUEUE, {
    connection: createRedisConnection(),
  });
  private readonly rewriteStructureQueue = new Queue<JobPayload, void, string>(REWRITE_STRUCTURE_QUEUE, {
    connection: createRedisConnection(),
  });

  async enqueueAnalysisJob(jobId: string) {
    await this.analysisQueue.add(
      'analysis-job',
      { jobId },
      {
        jobId: `analysis-${jobId}`,
        removeOnComplete: 100,
        removeOnFail: 1000,
      },
    );

    this.logger.log(`Enqueued analysis job ${jobId}`);
  }

  async enqueueRewritePlanningJob(jobId: string) {
    await this.rewritePlanningQueue.add(
      'rewrite-planning-job',
      { jobId },
      {
        jobId: `rewrite-planning-${jobId}`,
        removeOnComplete: 100,
        removeOnFail: 1000,
      },
    );

    this.logger.log(`Enqueued rewrite planning job ${jobId}`);
  }

  async enqueueRewriteDraftingJob(jobId: string) {
    await this.rewriteDraftingQueue.add(
      'rewrite-drafting-job',
      { jobId },
      {
        jobId: `rewrite-drafting-${jobId}`,
        removeOnComplete: 100,
        removeOnFail: 1000,
      },
    );

    this.logger.log(`Enqueued rewrite drafting job ${jobId}`);
  }

  async enqueueRewriteJob(jobId: string) {
    return this.enqueueRewritePlanningJob(jobId);
  }

  async enqueueRewriteStructureJob(jobId: string) {
    await this.rewriteStructureQueue.add(
      'rewrite-structure-job',
      { jobId },
      {
        jobId: `rewrite-structure-${jobId}`,
        removeOnComplete: 100,
        removeOnFail: 1000,
      },
    );

    this.logger.log(`Enqueued rewrite structure job ${jobId}`);
  }

  async enqueueArtifactInterpretationJob(jobId: string) {
    await this.artifactInterpretationQueue.add(
      'artifact-interpretation-job',
      { jobId },
      {
        jobId: `artifact-interpretation-${jobId}`,
        removeOnComplete: 100,
        removeOnFail: 1000,
      },
    );

    this.logger.log(`Enqueued artifact interpretation job ${jobId}`);
  }

  async onModuleDestroy() {
    await Promise.all([
      this.analysisQueue.close(),
      this.artifactInterpretationQueue.close(),
      this.rewritePlanningQueue.close(),
      this.rewriteDraftingQueue.close(),
      this.rewriteStructureQueue.close(),
    ]);
  }
}
