import { Module } from '@nestjs/common';
import { SettingsController } from './settings.controller';
import { RuntimeModelSettingsService } from './runtime-model-settings.service';
import { SettingsService } from './settings.service';

@Module({
  controllers: [SettingsController],
  providers: [SettingsService, RuntimeModelSettingsService],
  exports: [RuntimeModelSettingsService, SettingsService],
})
export class SettingsModule {}
