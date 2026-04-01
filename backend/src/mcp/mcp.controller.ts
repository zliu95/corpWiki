import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { McpAccessGuard } from './mcp-access.guard';
import { McpService } from './mcp.service';

@UseGuards(McpAccessGuard)
@Controller('mcp')
export class McpController {
  constructor(private readonly mcpService: McpService) {}

  @Get()
  getServerInfo() {
    return {
      name: 'corpwiki-mcp',
      version: '0.1.0',
      capabilities: {
        tools: true,
      },
    };
  }

  @Get('tools')
  listTools() {
    return this.mcpService.listTools();
  }

  @Post('call')
  callTool(
    @Body() body: { name: string; arguments?: Record<string, unknown> },
    @Req() req: { mcpAccess?: { allowedBookIds?: string[] } },
  ) {
    return this.mcpService.callTool(
      body.name,
      body.arguments ?? {},
      req.mcpAccess?.allowedBookIds ?? [],
    );
  }
}
