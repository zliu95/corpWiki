import { Controller, Get, Param, Query } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { EntryService } from './entry.service';

@Controller()
export class EntryController {
  constructor(private readonly entryService: EntryService) {}

  @Get('books/:bookId/entries')
  listEntries(
    @Param('bookId') bookId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.entryService.listEntries(bookId, query);
  }

  @Get('entries/:id')
  getEntry(@Param('id') id: string) {
    return this.entryService.getEntry(id);
  }

  @Get('entries/:id/history')
  getEntryHistory(@Param('id') id: string) {
    return this.entryService.getEntryHistory(id);
  }

  @Get('paragraph-blocks/:id/history')
  getParagraphHistory(@Param('id') id: string) {
    return this.entryService.getParagraphHistory(id);
  }

  @Get('entries/:id/review')
  getEntryReview(@Param('id') id: string) {
    return this.entryService.getEntryReview(id);
  }
}

