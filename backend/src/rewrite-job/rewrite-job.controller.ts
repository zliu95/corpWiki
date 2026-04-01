import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { RequestUser } from '../common/types/request-user.type';
import { CreateRewriteJobDto } from './dto/create-rewrite-job.dto';
import { RewriteJobService } from './rewrite-job.service';

@Controller()
export class RewriteJobController {
  constructor(private readonly rewriteJobService: RewriteJobService) {}

  @Post('books/:bookId/rewrite-jobs')
  createRewriteJob(
    @Param('bookId') bookId: string,
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateRewriteJobDto,
  ) {
    return this.rewriteJobService.createRewriteJob(bookId, user.id, dto);
  }

  @Post('books/:bookId/restructure')
  reorganizeBookStructure(
    @Param('bookId') bookId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.rewriteJobService.reorganizeBookStructure(bookId, user.id);
  }

  @Post('books/:bookId/regenerate')
  regenerateBookEntries(
    @Param('bookId') bookId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.rewriteJobService.regenerateBookEntries(bookId, user.id);
  }

  @Get('books/:bookId/rewrite-jobs')
  listRewriteJobs(
    @Param('bookId') bookId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.rewriteJobService.listRewriteJobs(bookId, query);
  }

  @Get('rewrite-jobs')
  listAllRewriteJobs(@Query() query: PaginationQueryDto) {
    return this.rewriteJobService.listAllRewriteJobs(query);
  }

  @Get('rewrite-jobs/:id')
  getRewriteJob(@Param('id') id: string) {
    return this.rewriteJobService.getRewriteJob(id);
  }

  @Post('rewrite-jobs/:id/enqueue')
  enqueueRewriteJob(@Param('id') id: string) {
    return this.rewriteJobService.enqueueRewriteJob(id);
  }

  @Post('rewrite-jobs/:id/run')
  runRewriteJob(@Param('id') id: string) {
    return this.rewriteJobService.runRewriteJob(id);
  }

  @Post('rewrite-jobs/:id/run-dev')
  runRewriteJobDev(@Param('id') id: string) {
    return this.rewriteJobService.runRewriteJobDev(id);
  }
}
