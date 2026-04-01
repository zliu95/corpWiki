import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { AskQuestionDto } from './dto/ask-question.dto';
import { QaService } from './qa.service';

@Controller()
export class QaController {
  constructor(private readonly qaService: QaService) {}

  @Get('qa')
  askGlobalQuestion(@Query() query: AskQuestionDto) {
    return this.qaService.answerQuestion(query);
  }

  @Post('qa')
  askGlobalQuestionPost(@Body() body: AskQuestionDto) {
    return this.qaService.answerQuestion(body);
  }

  @Get('books/:bookId/qa')
  askBookQuestion(@Param('bookId') bookId: string, @Query() query: AskQuestionDto) {
    return this.qaService.answerQuestion({
      ...query,
      bookId,
    });
  }

  @Post('books/:bookId/qa')
  askBookQuestionPost(
    @Param('bookId') bookId: string,
    @Body() body: AskQuestionDto,
  ) {
    return this.qaService.answerQuestion({
      ...body,
      bookId,
    });
  }
}

