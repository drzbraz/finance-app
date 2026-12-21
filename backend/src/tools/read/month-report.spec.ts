import { DEFAULT_SETTINGS, mergeRecurring, monthReport, type Goal, type RecurringItem } from '@finance/shared';
import { tx } from '../../testing/factories.js';
import { seededDeps, TODAY } from '../../testing/tool-deps.js';
import { monthReportTool } from './month-report.js';

const rent: RecurringItem = { key: 'fixed|Aluguel', type: 'fixed', description: 'Aluguel', dueDay: 5, expectedAmount: 800, active: true, removed: false };
const goal: Goal = { id: 'g', name: 'Reserva', target: 500, currency: 'EUR', source: 'manual', contributions: [], createdAt: '2026-01-01T00:00:00.000Z' };
const last = [tx({ year: 2025, month: 12, category: 'Lazer', amount: 60 }), tx({ year: 2025, month: 11, category: 'Lazer', amount: 40 })];
const txs = [
  tx({ year: 2026, month: 1, type: 'income', amount: 3000 }),
  tx({ year: 2026, month: 1, type: 'fixed', description: 'Aluguel', amount: 800 }),
  tx({ year: 2026, month: 1, category: 'Lazer', amount: 200 }),
  tx({ year: 2026, month: 1, type: 'investment', amount: 600 }),
];
const settings = { savingsRateTarget: 0.2 };

describe('month_report', () => {
  it('matches Relatório, with last year for the history of a January report', async () => {
    const deps = seededDeps({ txs: { 2025: last, 2026: txs }, recurring: [rent], goals: [goal], settings });
    const result = await monthReportTool(deps).run({ year: 2026, month: 1 }, { today: TODAY });
    expect(result).toEqual(
      monthReport({ txs: [...last, ...txs], recurring: mergeRecurring(txs, [rent], 1), goals: [goal], settings: { ...DEFAULT_SETTINGS, ...settings }, year: 2026, month: 1, today: TODAY }),
    );
    expect(result).toMatchObject({ income: 3000, expenses: 1000, investments: 600, saldo: 1400, savingsRate: 0.2, savingsTarget: 0.2 });
    expect(result.biggestChanges[0]).toMatchObject({ category: 'Lazer', spent: 200 });
    expect(result.biggestChanges[0].usual).not.toBe(0);
  });

  it('is a strict read tool', () => {
    expect(monthReportTool(seededDeps())).toMatchObject({ name: 'month_report', kind: 'read', inputSchema: { additionalProperties: false, required: ['year', 'month'] } });
  });
});
