import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { RequestUser } from '../common/types/request-user.type';
import { ArtifactJobService } from './artifact-job.service';

@Controller('artifact-jobs')
export class ArtifactJobController {
  constructor(private readonly artifactJobService: ArtifactJobService) {}

  @Get()
  listArtifactInterpretationJobs(@Query() query: PaginationQueryDto) {
    return this.artifactJobService.listArtifactInterpretationJobs(query);
  }

  @Get(':id')
  getArtifactInterpretationJob(@Param('id') id: string) {
    return this.artifactJobService.getArtifactInterpretationJob(id);
  }

  @Post(':id/enqueue')
  enqueueArtifactInterpretationJob(@Param('id') id: string) {
    return this.artifactJobService.enqueueArtifactInterpretationJob(id);
  }

  @Post('trusted-documents/:trustedDocumentId/enqueue')
  enqueueTrustedDocumentArtifactInterpretationJobs(
    @Param('trustedDocumentId') trustedDocumentId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.artifactJobService.enqueuePendingArtifactJobsForTrustedDocument(
      trustedDocumentId,
      user.id,
    );
  }
}
