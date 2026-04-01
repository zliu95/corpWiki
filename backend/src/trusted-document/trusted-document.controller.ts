import { Body, Controller, Delete, Get, Param, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { RequestUser } from '../common/types/request-user.type';
import { CreateTrustedDocumentDto } from './dto/create-trusted-document.dto';
import { ReviewTrustedDocumentDto } from './dto/review-trusted-document.dto';
import { TrustedDocumentService } from './trusted-document.service';

@Controller()
export class TrustedDocumentController {
  constructor(
    private readonly trustedDocumentService: TrustedDocumentService,
  ) {}

  @Post('source-assets/:sourceAssetId/trusted-documents')
  createTrustedDocument(
    @Param('sourceAssetId') sourceAssetId: string,
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateTrustedDocumentDto,
  ) {
    return this.trustedDocumentService.createTrustedDocumentFromSourceAsset(
      sourceAssetId,
      user.id,
      dto,
    );
  }

  @Get('trusted-documents')
  listAllTrustedDocuments(@Query() query: PaginationQueryDto) {
    return this.trustedDocumentService.listTrustedDocuments(null, query);
  }

  @Get('trusted-documents/:id')
  getTrustedDocument(@Param('id') id: string) {
    return this.trustedDocumentService.getTrustedDocumentDetail(id);
  }

  @Delete('trusted-documents/:id')
  deleteTrustedDocument(@Param('id') id: string) {
    return this.trustedDocumentService.deleteTrustedDocument(id);
  }

  @Get('trusted-documents/:id/artifacts/:artifactId')
  async getTrustedDocumentArtifact(
    @Param('id') id: string,
    @Param('artifactId') artifactId: string,
    @Res() res: Response,
  ) {
    const filePath = await this.trustedDocumentService.getTrustedDocumentArtifactPath(
      id,
      artifactId,
    );
    return res.sendFile(filePath);
  }

  @Get('books/:bookId/trusted-documents')
  listTrustedDocuments(
    @Param('bookId') bookId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.trustedDocumentService.listTrustedDocuments(bookId, query);
  }

  @Post('books/:bookId/trusted-documents/:id/link')
  linkTrustedDocumentToBook(
    @Param('bookId') bookId: string,
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.trustedDocumentService.linkTrustedDocumentToBook(id, bookId, user.id);
  }

  @Get('books/:bookId/trusted-documents/:id/unlink-preview')
  previewUnlinkTrustedDocumentFromBook(
    @Param('bookId') bookId: string,
    @Param('id') id: string,
  ) {
    return this.trustedDocumentService.previewUnlinkTrustedDocumentFromBook(id, bookId);
  }

  @Delete('books/:bookId/trusted-documents/:id/link')
  unlinkTrustedDocumentFromBook(
    @Param('bookId') bookId: string,
    @Param('id') id: string,
  ) {
    return this.trustedDocumentService.unlinkTrustedDocumentFromBook(id, bookId);
  }

  @Post('trusted-documents/:id/approve')
  approveTrustedDocument(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body() dto: ReviewTrustedDocumentDto,
  ) {
    return this.trustedDocumentService.approveTrustedDocument(
      id,
      user.id,
      dto.comment,
    );
  }

  @Post('trusted-documents/:id/reject')
  rejectTrustedDocument(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body() dto: ReviewTrustedDocumentDto,
  ) {
    return this.trustedDocumentService.rejectTrustedDocument(
      id,
      user.id,
      dto.comment,
    );
  }
}
