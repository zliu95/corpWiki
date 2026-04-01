import { Module } from '@nestjs/common';
import { TocController } from './toc.controller';
import { TocService } from './toc.service';

@Module({
  controllers: [TocController],
  providers: [TocService],
  exports: [TocService],
})
export class TocModule {}
