import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequestUser } from '../common/types/request-user.type';
import { CreateBookNodeDto } from './dto/create-book-node.dto';
import { UpdateBookNodeDto } from './dto/update-book-node.dto';
import { TocService } from './toc.service';

@Controller()
export class TocController {
  constructor(private readonly tocService: TocService) {}

  @Get('books/:bookId/toc')
  getBookToc(@Param('bookId') bookId: string) {
    return this.tocService.getBookToc(bookId);
  }

  @Post('books/:bookId/toc/nodes')
  createBookNode(
    @Param('bookId') bookId: string,
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateBookNodeDto,
  ) {
    return this.tocService.createBookNode(bookId, user.id, dto);
  }

  @Patch('books/:bookId/toc/nodes/:nodeId')
  updateBookNode(
    @Param('nodeId') nodeId: string,
    @CurrentUser() user: RequestUser,
    @Body() dto: UpdateBookNodeDto,
  ) {
    return this.tocService.updateBookNode(nodeId, user.id, dto);
  }

  @Delete('books/:bookId/toc/nodes/:nodeId')
  deleteBookNode(@Param('nodeId') nodeId: string) {
    return this.tocService.deleteBookNode(nodeId);
  }
}
