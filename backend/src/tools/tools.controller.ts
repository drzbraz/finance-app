import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ToolsService } from './tools.service.js';

@Controller('tools')
export class ToolsController {
  constructor(private readonly tools: ToolsService) {}

  @Get()
  list(): { name: string; description: string; kind: 'read' | 'write'; inputSchema: Record<string, unknown> }[] {
    return this.tools.list().map(({ name, description, kind, inputSchema }) => ({ name, description, kind, inputSchema }));
  }

  @Post(':name')
  @HttpCode(HttpStatus.OK)
  run(@Param('name') name: string, @Body() body: unknown): Promise<unknown> {
    return this.tools.runRead(name, body);
  }
}
