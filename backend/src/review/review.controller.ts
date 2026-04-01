import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequestUser } from '../common/types/request-user.type';
import { ListReviewTasksDto } from './dto/list-review-tasks.dto';
import { ReviewDecisionDto } from './dto/review-decision.dto';
import { ReviewService } from './review.service';

@Controller()
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Get('review-tasks')
  listReviewTasks(@Query() query: ListReviewTasksDto) {
    return this.reviewService.listReviewTasks(query);
  }

  @Post('entry-title-revisions/:id/approve')
  approveEntryTitleRevision(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body() dto: ReviewDecisionDto,
  ) {
    return this.reviewService.approveEntryTitleRevision(id, user.id, dto.comment);
  }

  @Post('entry-title-revisions/:id/reject')
  rejectEntryTitleRevision(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body() dto: ReviewDecisionDto,
  ) {
    return this.reviewService.rejectEntryTitleRevision(id, user.id, dto.comment);
  }

  @Post('paragraph-versions/:id/approve')
  approveParagraphVersion(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body() dto: ReviewDecisionDto,
  ) {
    return this.reviewService.approveParagraphVersion(id, user.id, dto.comment);
  }

  @Post('paragraph-versions/:id/reject')
  rejectParagraphVersion(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body() dto: ReviewDecisionDto,
  ) {
    return this.reviewService.rejectParagraphVersion(id, user.id, dto.comment);
  }
}

