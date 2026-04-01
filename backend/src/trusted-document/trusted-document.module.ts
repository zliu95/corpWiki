import { Module } from '@nestjs/common';
import { TrustedDocumentController } from './trusted-document.controller';
import { TrustedDocumentService } from './trusted-document.service';

@Module({
  controllers: [TrustedDocumentController],
  providers: [TrustedDocumentService],
  exports: [TrustedDocumentService],
})
export class TrustedDocumentModule {}

