import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { AskQuestionDto } from '../qa/dto/ask-question.dto';
import { SearchFragmentsDto } from '../search/dto/search-fragments.dto';
import { KnowledgeBaseAccessGuard } from './knowledge-base-access.guard';
import { KnowledgeBaseService } from './knowledge-base.service';

@UseGuards(KnowledgeBaseAccessGuard)
@Controller('knowledge-bases')
export class KnowledgeBaseController {
  constructor(private readonly knowledgeBaseService: KnowledgeBaseService) {}

  @Get()
  listKnowledgeBases(
    @Query() query: PaginationQueryDto,
    @Req() req: { knowledgeBaseAccess?: { allowedBookIds?: string[] } },
  ) {
    return this.knowledgeBaseService.listPublishedKnowledgeBases(
      query,
      req.knowledgeBaseAccess?.allowedBookIds ?? [],
    );
  }

  @Get(':bookId')
  getKnowledgeBase(
    @Param('bookId') bookId: string,
    @Req() req: { knowledgeBaseAccess?: { allowedBookIds?: string[] } },
  ) {
    return this.knowledgeBaseService.getKnowledgeBase(
      bookId,
      req.knowledgeBaseAccess?.allowedBookIds ?? [],
    );
  }

  @Get(':bookId/toc')
  getKnowledgeBaseToc(
    @Param('bookId') bookId: string,
    @Req() req: { knowledgeBaseAccess?: { allowedBookIds?: string[] } },
  ) {
    return this.knowledgeBaseService.getKnowledgeBaseToc(
      bookId,
      req.knowledgeBaseAccess?.allowedBookIds ?? [],
    );
  }

  @Get(':bookId/entries')
  listKnowledgeBaseEntries(
    @Param('bookId') bookId: string,
    @Query() query: PaginationQueryDto,
    @Req() req: { knowledgeBaseAccess?: { allowedBookIds?: string[] } },
  ) {
    return this.knowledgeBaseService.listKnowledgeBaseEntries(
      bookId,
      query,
      req.knowledgeBaseAccess?.allowedBookIds ?? [],
    );
  }

  @Get(':bookId/entries/:entryId')
  getKnowledgeBaseEntry(
    @Param('bookId') bookId: string,
    @Param('entryId') entryId: string,
    @Req() req: { knowledgeBaseAccess?: { allowedBookIds?: string[] } },
  ) {
    return this.knowledgeBaseService.getKnowledgeBaseEntry(
      bookId,
      entryId,
      req.knowledgeBaseAccess?.allowedBookIds ?? [],
    );
  }

  @Get(':bookId/entries/:entryId/paragraphs')
  getKnowledgeBaseEntryParagraphs(
    @Param('bookId') bookId: string,
    @Param('entryId') entryId: string,
    @Req() req: { knowledgeBaseAccess?: { allowedBookIds?: string[] } },
  ) {
    return this.knowledgeBaseService.getKnowledgeBaseEntryParagraphs(
      bookId,
      entryId,
      req.knowledgeBaseAccess?.allowedBookIds ?? [],
    );
  }

  @Get(':bookId/evidence-sets/:evidenceSetId')
  getKnowledgeBaseEvidenceSet(
    @Param('bookId') bookId: string,
    @Param('evidenceSetId') evidenceSetId: string,
    @Req() req: { knowledgeBaseAccess?: { allowedBookIds?: string[] } },
  ) {
    return this.knowledgeBaseService.getKnowledgeBaseEvidenceSet(
      bookId,
      evidenceSetId,
      req.knowledgeBaseAccess?.allowedBookIds ?? [],
    );
  }

  @Get(':bookId/search')
  searchKnowledgeBase(
    @Param('bookId') bookId: string,
    @Query() query: SearchFragmentsDto,
    @Req() req: { knowledgeBaseAccess?: { allowedBookIds?: string[] } },
  ) {
    return this.knowledgeBaseService.searchKnowledgeBaseFragments(
      bookId,
      query,
      req.knowledgeBaseAccess?.allowedBookIds ?? [],
    );
  }

  @Get(':bookId/qa')
  askKnowledgeBase(
    @Param('bookId') bookId: string,
    @Query() query: AskQuestionDto,
    @Req() req: { knowledgeBaseAccess?: { allowedBookIds?: string[] } },
  ) {
    return this.knowledgeBaseService.answerKnowledgeBaseQuestion(
      bookId,
      query,
      req.knowledgeBaseAccess?.allowedBookIds ?? [],
    );
  }
}
