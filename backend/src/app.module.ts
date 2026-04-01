import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { BookModule } from './book/book.module';
import { SourceAssetModule } from './source-asset/source-asset.module';
import { TrustedDocumentModule } from './trusted-document/trusted-document.module';
import { AnalysisJobModule } from './analysis-job/analysis-job.module';
import { RewriteJobModule } from './rewrite-job/rewrite-job.module';
import { ReviewModule } from './review/review.module';
import { EntryModule } from './entry/entry.module';
import { EvidenceModule } from './evidence/evidence.module';
import { TocModule } from './toc/toc.module';
import { LlmModule } from './llm/llm.module';
import { SearchModule } from './search/search.module';
import { QaModule } from './qa/qa.module';
import { JobQueueModule } from './job-queue/job-queue.module';
import { SettingsModule } from './settings/settings.module';
import { ArtifactJobModule } from './artifact-job/artifact-job.module';
import { KnowledgeBaseModule } from './knowledge-base/knowledge-base.module';
import { McpModule } from './mcp/mcp.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    JobQueueModule,
    LlmModule,
    AuthModule,
    PrismaModule,
    StorageModule,
    BookModule,
    SourceAssetModule,
    TrustedDocumentModule,
    ArtifactJobModule,
    AnalysisJobModule,
    RewriteJobModule,
    ReviewModule,
    EntryModule,
    EvidenceModule,
    TocModule,
    SearchModule,
    QaModule,
    SettingsModule,
    KnowledgeBaseModule,
    McpModule,
  ],
})
export class AppModule {}
