import { Module } from '@nestjs/common';
import { EvidenceModule } from '../evidence/evidence.module';
import { EntryModule } from '../entry/entry.module';
import { QaModule } from '../qa/qa.module';
import { SearchModule } from '../search/search.module';
import { SettingsModule } from '../settings/settings.module';
import { TocModule } from '../toc/toc.module';
import { KnowledgeBaseAccessGuard } from './knowledge-base-access.guard';
import { KnowledgeBaseController } from './knowledge-base.controller';
import { KnowledgeBaseService } from './knowledge-base.service';

@Module({
  imports: [TocModule, EntryModule, SearchModule, QaModule, SettingsModule, EvidenceModule],
  controllers: [KnowledgeBaseController],
  providers: [KnowledgeBaseService, KnowledgeBaseAccessGuard],
  exports: [KnowledgeBaseService],
})
export class KnowledgeBaseModule {}
