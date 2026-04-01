import { Module } from '@nestjs/common';
import { SearchModule } from '../search/search.module';
import { SettingsModule } from '../settings/settings.module';
import { RewriteJobController } from './rewrite-job.controller';
import { RewriteGenerationService } from './rewrite-generation.service';
import { RewriteJobService } from './rewrite-job.service';

@Module({
  imports: [SearchModule, SettingsModule],
  controllers: [RewriteJobController],
  providers: [RewriteJobService, RewriteGenerationService],
  exports: [RewriteJobService],
})
export class RewriteJobModule {}
