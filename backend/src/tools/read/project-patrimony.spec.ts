import { DEFAULT_SETTINGS, projectPatrimony } from '@finance/shared';
import { tx } from '../../testing/factories.js';
import { seededDeps, TODAY } from '../../testing/tool-deps.js';
import { projectPatrimonyTool } from './project-patrimony.js';

const last = [tx({ year: 2025, month: 12, type: 'income', amount: 2000 }), tx({ year: 2025, month: 12, type: 'variable', amount: 500 })];
const thisYear = [
  tx({ year: 2026, month: 9, type: 'income', amount: 3000 }),
  tx({ year: 2026, month: 9, type: 'fixed', amount: 1000 }),
  tx({ year: 2026, month: 10, type: 'income', amount: 9000 }), // today's month does not count
];
const settings = { patrimonyBR: 60000, patrimonyEU: 10000, goalBRL: 120000, eurBrlRate: 6 };
const make = () => projectPatrimonyTool(seededDeps({ txs: { 2025: last, 2026: thisYear }, settings }));
const full = { ...DEFAULT_SETTINGS, ...settings };

describe('project_patrimony', () => {
  it('equals the Projeção card for the same inputs, history spanning both years', async () => {
    const result = await make().run({ months: 24, extraMonthly: 100, annualReturn: 0.05 }, { today: TODAY });
    expect(result).toEqual(projectPatrimony({ settings: full, txs: [...last, ...thisYear], today: TODAY, months: 24, extraMonthly: 100, annualReturn: 0.05 }));
    expect(result.monthlyContribution).toBe(1750 + 100);
    expect(result.points).toHaveLength(24);
  });

  it('treats null extra and return as zero', async () => {
    const result = await make().run({ months: 12, extraMonthly: null, annualReturn: null }, { today: TODAY });
    expect(result).toEqual(projectPatrimony({ settings: full, txs: [...last, ...thisYear], today: TODAY, months: 12 }));
  });

  it('goes up to 120 months', async () => {
    expect((await make().run({ months: 120, extraMonthly: null, annualReturn: null }, { today: TODAY })).points).toHaveLength(120);
  });

  it('has the documented schema', () => {
    expect(make()).toMatchObject({
      name: 'project_patrimony',
      kind: 'read',
      inputSchema: { additionalProperties: false, required: ['months', 'extraMonthly', 'annualReturn'], properties: { months: { minimum: 12, maximum: 120 } } },
    });
  });
});
