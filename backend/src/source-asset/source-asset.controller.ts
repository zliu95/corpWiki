import { Body, Controller, Get, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import multer from 'multer';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { RequestUser } from '../common/types/request-user.type';
import { CreateSourceAssetDto } from './dto/create-source-asset.dto';
import { SourceAssetService } from './source-asset.service';

@Controller()
export class SourceAssetController {
  constructor(private readonly sourceAssetService: SourceAssetService) {}

  @Post('source-assets')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
    }),
  )
  createSourceAssetGlobal(
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateSourceAssetDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.sourceAssetService.createSourceAsset(user.id, dto, file);
  }

  @Get('source-assets')
  listSourceAssetsGlobal(@Query() query: PaginationQueryDto) {
    return this.sourceAssetService.listSourceAssets(query);
  }
}
