import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { ArtifactJobController } from './artifact-job.controller';
import { ArtifactJobService } from './artifact-job.service';

@Module({
  imports: [SettingsModule],
  controllers: [ArtifactJobController],
  providers: [ArtifactJobService],
  exports: [ArtifactJobService],
})
export class ArtifactJobModule {}

