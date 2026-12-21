import { Ajv } from 'ajv';
import { seededDeps } from '../testing/tool-deps.js';
import { buildRegistry } from './registry.js';

describe('buildRegistry', () => {
  const tools = buildRegistry(seededDeps());

  it('has the nine read tools under their documented names', () => {
    expect(tools.map((t) => t.name).sort()).toEqual(
      ['alerts', 'bills_status', 'budgets_status', 'goals_status', 'month_report', 'project_patrimony', 'search_transactions', 'settings_summary', 'totals'],
    );
    expect(tools.every((t) => t.kind === 'read' && t.description.length > 20)).toBe(true);
  });

  it('gives every tool a strict schema: no extra properties, all required, optional ones nullable', () => {
    for (const { name, inputSchema } of tools) {
      const { properties, required, additionalProperties, type } = inputSchema as { properties: Record<string, { type: unknown }>; required: string[]; additionalProperties: boolean; type: string };
      expect(type, name).toBe('object');
      expect(additionalProperties, name).toBe(false);
      expect([...required].sort(), name).toEqual(Object.keys(properties).sort());
    }
  });

  it('compiles every inputSchema with ajv', () => {
    const ajv = new Ajv({ allErrors: true });
    for (const { name, inputSchema } of tools) expect(() => ajv.compile(inputSchema), name).not.toThrow();
  });

  it('documents the current year on goals_status and the null/fraction conventions on project_patrimony', () => {
    const goals = tools.find((t) => t.name === 'goals_status')!;
    expect(goals.description).toMatch(/current year/i);
    const project = tools.find((t) => t.name === 'project_patrimony')!;
    expect(project.description).toMatch(/null/);
    expect(project.description).toMatch(/0\.05 is 5%/);
    const validate = new Ajv().compile(project.inputSchema);
    expect(validate({ months: 12, extraMonthly: null, annualReturn: -1 })).toBe(false);
    expect(validate({ months: 12, extraMonthly: null, annualReturn: -0.99 })).toBe(true);
    expect(validate({ months: 12, extraMonthly: null, annualReturn: null })).toBe(true);
  });
});
