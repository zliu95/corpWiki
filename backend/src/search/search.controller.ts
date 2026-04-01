import { Controller, Get, Param, Query } from '@nestjs/common';
import { SearchFragmentsDto } from './dto/search-fragments.dto';
import { SearchService } from './search.service';

@Controller()
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('search/fragments')
  searchFragments(@Query() query: SearchFragmentsDto) {
    return this.searchService.searchFragments(query);
  }

  @Get('books/:bookId/search/fragments')
  searchBookFragments(
    @Param('bookId') bookId: string,
    @Query() query: SearchFragmentsDto,
  ) {
    return this.searchService.searchFragments({
      ...query,
      bookId,
    });
  }
}

