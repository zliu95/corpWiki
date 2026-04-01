import { Module } from '@nestjs/common';
import { SourceAssetController } from './source-asset.controller';
import { SourceAssetService } from './source-asset.service';

@Module({
  controllers: [SourceAssetController],
  providers: [SourceAssetService],
  exports: [SourceAssetService],
})
export class SourceAssetModule {}

