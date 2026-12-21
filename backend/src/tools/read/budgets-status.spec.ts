import { budgetStatus } from '@finance/shared';
import { tx } from '../../testing/factories.js';
import { seededDeps, TODAY } from '../../testing/tool-deps.js';
import { budgetsStatusTool } from './budgets-status.js';

const txs = [
  tx({ year: 2026, month: 10, category: 'Mercado', amount: 90 }),
  tx({ year: 2026, month: 10, category: 'Lazer', amount: 130 }),
  tx({ year: 2026, month: 9, category: 'Lazer', amount: 500 }),
];
const budgets = [
  { category: 'Mercado', monthlyLimit: 100 },
  { category: 'Lazer', monthlyLimit: 100 },
  { category: 'Casa', monthlyLimit: 50 },
];

describe('budgets_status', () => {
  it('matches the Orçamentos screen for the month asked', async () => {
    const result = await budgetsStatusTool(seededDeps({ txs: { 2026: txs }, budgets })).run({ year: 2026, month: 10 }, { today: TODAY });
    expect(result).toEqual(budgetStatus(txs, budgets, 10));
    expect(result.find((b) => b.category === 'Mercado')).toMatchObject({ spent: 90, state: 'warning' });
    expect(result.find((b) => b.category === 'Lazer')).toMatchObject({ spent: 130, state: 'over' });
  });

  it('is a strict read tool', () => {
    expect(budgetsStatusTool(seededDeps())).toMatchObject({ name: 'budgets_status', kind: 'read', inputSchema: { additionalProperties: false, required: ['year', 'month'] } });
  });
});
