import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { RequestUser } from '../common/types/request-user.type';
import { AnalysisJobService } from './analysis-job.service';
import { CreateAnalysisJobDto } from './dto/create-analysis-job.dto';

@Controller()
export class AnalysisJobController {
  constructor(private readonly analysisJobService: AnalysisJobService) {}

  @Post('analysis-jobs')
  createAnalysisJobGlobal(
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateAnalysisJobDto,
  ) {
    return this.analysisJobService.createAnalysisJob(user.id, dto);
  }

  @Get('analysis-jobs')
  listAnalysisJobsGlobal(@Query() query: PaginationQueryDto) {
    return this.analysisJobService.listAnalysisJobs(query);
  }

  @Get('analysis-jobs/:id')
  getAnalysisJob(@Param('id') id: string) {
    return this.analysisJobService.getAnalysisJob(id);
  }

  @Post('analysis-jobs/:id/enqueue')
  enqueueAnalysisJob(@Param('id') id: string) {
    return this.analysisJobService.enqueueAnalysisJob(id);
  }

  @Post('analysis-jobs/:id/run')
  runAnalysisJob(@Param('id') id: string) {
    return this.analysisJobService.runAnalysisJob(id);
  }

  @Post('analysis-jobs/:id/run-dev')
  runAnalysisJobDev(@Param('id') id: string) {
    return this.analysisJobService.runAnalysisJobDev(id);
  }
}
