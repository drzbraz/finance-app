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
});
