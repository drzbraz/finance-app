import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ValidateFunction } from 'ajv';
import { createToolAjv } from './ajv.js';
import { Clock } from '../common/clock.js';
import { TOOL_REGISTRY } from './registry.js';
import type { ToolDef } from './tool.js';

@Injectable()
export class ToolsService {
  private readonly ajv = createToolAjv();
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
    const filled = this.validate(tool, input);
    return tool.run(filled, { today: this.clock.now() });
  }

  private validate(tool: ToolDef, input: unknown): unknown {
    let validator = this.validators.get(tool.name);
    if (!validator) {
      validator = this.ajv.compile(tool.inputSchema);
      this.validators.set(tool.name, validator);
    }
    const filled = fillNullable(tool.inputSchema, input);
    if (validator(filled)) return filled;
    const message = (validator.errors ?? []).map((e) => {
      const extra = e.keyword === 'additionalProperties' ? ` (${String(e.params.additionalProperty)})` : '';
      return `${e.instancePath || 'input'} ${e.message}${extra}`.trim();
    });
    throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message });
  }
}

/**
 * Schemas are strict (every property required, optional ones nullable), but a natural call leaves optional keys out.
 * Missing top-level properties whose type allows null are filled with null before validating; the input is not mutated.
 */
function fillNullable(schema: Record<string, unknown>, input: unknown): unknown {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return input;
  const properties = (schema.properties ?? {}) as Record<string, { type?: unknown }>;
  const filled: Record<string, unknown> = { ...input };
  for (const [key, def] of Object.entries(properties)) {
    const types = Array.isArray(def.type) ? def.type : [def.type];
    if (!(key in filled) && types.includes('null')) filled[key] = null;
  }
  return filled;
}
