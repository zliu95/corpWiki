import { Module } from '@nestjs/common';
import { ArtifactJobModule } from '../artifact-job/artifact-job.module';
import { AnalysisJobController } from './analysis-job.controller';
import { AnalysisJobService } from './analysis-job.service';
import { DocumentParserService } from './document-parser.service';

@Module({
  imports: [ArtifactJobModule],
  controllers: [AnalysisJobController],
  providers: [AnalysisJobService, DocumentParserService],
  exports: [AnalysisJobService],
})
export class AnalysisJobModule {}
