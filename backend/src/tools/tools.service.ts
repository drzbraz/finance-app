import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Ajv, type ValidateFunction } from 'ajv';
import { Clock } from '../common/clock.js';
import { TOOL_REGISTRY } from './registry.js';
import type { ToolDef } from './tool.js';

@Injectable()
export class ToolsService {
  private readonly ajv = new Ajv({ allErrors: true });
  private readonly validators = new Map<string, ValidateFunction>();

  constructor(
    @Inject(TOOL_REGISTRY) private readonly tools: ToolDef[],
    private readonly clock: Clock,
  ) {}

  list(): ToolDef[] {
    return this.tools;
  }

  get(name: string): ToolDef {
    const tool = this.tools.find((t) => t.name === name);
    if (!tool) throw new NotFoundException(`Tool ${name} not found`);
    return tool;
  }

  /** Validates the input against the tool's schema, then runs it. Write tools are refused here. */
  async runRead(name: string, input: unknown): Promise<unknown> {
    const tool = this.get(name);
    if (tool.kind !== 'read') throw new BadRequestException(`${name} is a write tool`);
    this.validate(tool, input);
    return tool.run(input, { today: this.clock.now() });
  }

  private validate(tool: ToolDef, input: unknown): void {
    let validator = this.validators.get(tool.name);
    if (!validator) {
      validator = this.ajv.compile(tool.inputSchema);
      this.validators.set(tool.name, validator);
    }
    if (validator(input)) return;
    const message = (validator.errors ?? []).map((e) => {
      const extra = e.keyword === 'additionalProperties' ? ` (${String(e.params.additionalProperty)})` : '';
      return `${e.instancePath || 'input'} ${e.message}${extra}`.trim();
    });
    throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message });
  }
}
