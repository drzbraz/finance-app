import { DEFAULT_SETTINGS, chargeAlerts, evaluateWatches, findSubscriptions, mergeRecurring, monthHealth, trends, type Budget, type Transaction, type Watch } from '@finance/shared';
import { tx } from '../../testing/factories.js';
import { seededDeps, TODAY } from '../../testing/tool-deps.js';
import { alertsTool } from './alerts.js';

// Netflix every month since May (a subscription); a doubled charge and a big Mercado spike in October.
const netflix = (year: number, month: number, id: string): Transaction => tx({ id, year, month, date: `${year}-${String(month).padStart(2, '0')}-10`, description: 'NETFLIX', amount: 12.99, category: 'Lazer' });
const last: Transaction[] = [];
const txs: Transaction[] = [
  ...[5, 6, 7, 8, 9, 10].map((m) => netflix(2026, m, `n${m}`)),
  tx({ id: 'm1', year: 2026, month: 10, date: '2026-10-02', description: 'Mercado Pao', category: 'Mercado', amount: 300 }),
  tx({ id: 'm2', year: 2026, month: 9, date: '2026-09-02', description: 'Mercado Pao', category: 'Mercado', amount: 150 }),
  tx({ id: 'm3', year: 2026, month: 8, date: '2026-08-02', description: 'Mercado Pao', category: 'Mercado', amount: 120 }),
  tx({ id: 'm4', year: 2026, month: 7, date: '2026-07-02', description: 'Mercado Pao', category: 'Mercado', amount: 100 }),
  tx({ id: 'm5', year: 2026, month: 6, date: '2026-06-02', description: 'Mercado Pao', category: 'Mercado', amount: 80 }),
  tx({ id: 'i', year: 2026, month: 10, type: 'income', description: 'Salario', amount: 2000 }),
];
const budgets: Budget[] = [{ category: 'Mercado', monthlyLimit: 150 }];
const watches: Watch[] = [{ id: 'w', name: 'Mercado', target: { kind: 'category', value: 'Mercado' }, period: 'month', condition: { kind: 'over', amount: 200 }, active: true, createdAt: '2026-01-01T00:00:00.000Z' }];
const seed = { txs: { 2025: last, 2026: txs }, budgets, watches };
const settings = DEFAULT_SETTINGS;

describe('alerts', () => {
  it("for today's month equals what Início shows: subscriptions, watches, charges, trends and health", async () => {
    const result = await alertsTool(seededDeps(seed)).run({ year: 2026, month: 10 }, { today: TODAY });
    const recurring = mergeRecurring(txs, [], 10);
    expect(result).toEqual({
      subscriptions: findSubscriptions([...last, ...txs], recurring, TODAY).items,
      charges: chargeAlerts([...last, ...txs], 2026, 10),
      trends: trends([...last, ...txs], budgets, 2026, 10, TODAY),
      watches: evaluateWatches(watches, [...last, ...txs], TODAY),
      health: monthHealth({ txs, prevYearTxs: last, budgets, recurring, settings, year: 2026, month: 10, today: TODAY }),
    });
    expect(result.subscriptions.map((s) => s.label.toLowerCase())).toContain('netflix');
    expect(result.watches).toHaveLength(1);
    expect(result.trends.length).toBeGreaterThan(0);
  });

  it('leaves subscriptions and watches empty for any other month, keeping the rest', async () => {
    const result = await alertsTool(seededDeps(seed)).run({ year: 2026, month: 9 }, { today: TODAY });
    expect(result.subscriptions).toEqual([]);
    expect(result.watches).toEqual([]);
    expect(result.charges).toEqual(chargeAlerts([...last, ...txs], 2026, 9));
    expect(result.health).toEqual(monthHealth({ txs, prevYearTxs: last, budgets, recurring: mergeRecurring(txs, [], 9), settings, year: 2026, month: 9, today: TODAY }));
  });

  it('leaves them empty for the same month of another year', async () => {
    const result = await alertsTool(seededDeps({ txs: { 2025: txs.map((t) => ({ ...t, year: 2025 })) }, watches })).run({ year: 2025, month: 10 }, { today: TODAY });
    expect(result.subscriptions).toEqual([]);
    expect(result.watches).toEqual([]);
  });

  it('is a strict read tool', () => {
    expect(alertsTool(seededDeps())).toMatchObject({ name: 'alerts', kind: 'read', inputSchema: { additionalProperties: false, required: ['year', 'month'] } });
  });
});
