import { Global, Module } from '@nestjs/common';
import { JobQueueService } from './job-queue.service';
import { JobQueueWorkerService } from './job-queue.worker';

@Global()
@Module({
  providers: [JobQueueService, JobQueueWorkerService],
  exports: [JobQueueService],
})
export class JobQueueModule {}
