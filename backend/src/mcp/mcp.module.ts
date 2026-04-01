import { Module } from '@nestjs/common';
import { KnowledgeBaseModule } from '../knowledge-base/knowledge-base.module';
import { SettingsModule } from '../settings/settings.module';
import { McpAccessGuard } from './mcp-access.guard';
import { McpController } from './mcp.controller';
import { McpService } from './mcp.service';

@Module({
  imports: [KnowledgeBaseModule, SettingsModule],
  controllers: [McpController],
  providers: [McpService, McpAccessGuard],
})
export class McpModule {}
