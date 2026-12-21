import { describe, expect, it } from 'vitest';
import { monthReport } from '../src/analytics/report.js';
import { DEFAULT_SETTINGS, type Goal, type RecurringItem } from '../src/types.js';
import { tx } from './helpers.js';

const settings = { ...DEFAULT_SETTINGS, savingsRateTarget: 0.2 };
const today = new Date(2026, 10, 2); // 2 Nov 2026: October is over.

const rent: RecurringItem = { key: 'fixed|Aluguel', type: 'fixed', description: 'Aluguel', dueDay: 5, expectedAmount: 700, active: true };
const gym: RecurringItem = { key: 'fixed|Ginásio', type: 'fixed', description: 'Ginásio', dueDay: 10, expectedAmount: 30, active: true };
const salary: RecurringItem = { key: 'income|Salário', type: 'income', description: 'Salário', expectedAmount: 3000, active: true };
const etf: RecurringItem = { key: 'investment|ETF', type: 'investment', description: 'ETF', expectedAmount: 200, active: true, optional: false };
const optionalEtf: RecurringItem = { ...etf, key: 'investment|Cripto', description: 'Cripto', expectedAmount: 999, optional: undefined };
const removed: RecurringItem = { ...gym, key: 'fixed|Velho', description: 'Velho', expectedAmount: 500, removed: true };
const inactive: RecurringItem = { ...gym, key: 'fixed|Parado', description: 'Parado', expectedAmount: 500, active: false };

let n = 0;
// Unique descriptions, so nothing looks like a subscription unless a test says so.
const at = (month: number, o: Parameters<typeof tx>[0], year = 2026) => tx({ year, month, description: `item ${++n}`, ...o });

// Report month: October 2026. Income 3000, rent 700 (paid), gym 30 (pending, due 10th: missed),
// ETF 200, groceries 400 + leisure 150, split dinner owing 40 back.
const OCT = [
  at(10, { type: 'income', description: 'Salário', category: 'Receita', amount: 3000 }),
  at(10, { type: 'fixed', description: 'Aluguel', category: 'Casa', amount: 700, paid: true }),
  at(10, { type: 'fixed', description: 'Ginásio', category: 'Saúde', amount: 30, paid: false }),
  at(10, { type: 'investment', description: 'ETF', category: 'Investimento', amount: 200 }),
  at(10, { category: 'Mercado', amount: 400 }),
  at(10, { category: 'Lazer', amount: 150 }),
  at(10, { category: 'Lazer', amount: 60, split: { people: 2, total: 100 } }),
];
// The three months before: groceries 300 each, leisure 50 each, restaurants 90 once (in July), Transporte 100 each in 2025.
const HISTORY = [
  ...[7, 8, 9].flatMap((m) => [at(m, { category: 'Mercado', amount: 300 }), at(m, { category: 'Lazer', amount: 50 })]),
  at(7, { category: 'Restaurantes', amount: 90 }),
];
const input = (o = {}) => ({ txs: [...HISTORY, ...OCT], recurring: [rent, gym, salary, etf], goals: [] as Goal[], settings, year: 2026, month: 10, today, ...o });

describe('monthReport totals', () => {
  it('sums income, expenses, investments and saldo of the month', () => {
    const r = monthReport(input());
    expect(r).toMatchObject({ year: 2026, month: 10, income: 3000, expenses: 1340, investments: 200, saldo: 1460, savingsTarget: 0.2 });
    expect(r.savingsRate).toBeCloseTo(200 / 3000, 6);
  });

  it('has no savings rate without income', () => {
    expect(monthReport(input({ txs: [at(10, { amount: 5 })] })).savingsRate).toBeNull();
  });

  it('ignores other months of the year and uses only the report year', () => {
    const r = monthReport(input({ txs: [...OCT, at(9, { type: 'income', amount: 9999, description: 'Salário' }), at(10, { type: 'income', amount: 1, description: 'x' }, 2025)] }));
    expect(r.income).toBe(3000);
  });

  it('works with a single year of data (no history)', () => {
    const r = monthReport(input({ txs: OCT }));
    expect(r.biggestChanges).toEqual([]);
    expect(r.nextMonth.expectedIncome).toBe(3000);
  });
});

describe('monthReport biggestChanges', () => {
  it('lists the top 3 flexible categories by |delta| against the mean of the 3 months before', () => {
    const r = monthReport(input());
    // Mercado 400 vs 300 (+100), Lazer 210 vs 50 (+160), Restaurantes 0 vs 30 (-30).
    expect(r.biggestChanges).toEqual([
      { category: 'Lazer', spent: 210, usual: 50, delta: 160 },
      { category: 'Mercado', spent: 400, usual: 300, delta: 100 },
      { category: 'Restaurantes', spent: 0, usual: 30, delta: -30 },
    ]);
  });

  it('keeps only 3, dropping the smallest change', () => {
    const r = monthReport(input({ txs: [...HISTORY, ...OCT, at(10, { category: 'Roupa', amount: 10 })] }));
    expect(r.biggestChanges.map((c) => c.category)).toEqual(['Lazer', 'Mercado', 'Restaurantes']);
  });

  it('looks across the year boundary in January', () => {
    const txs = [at(11, { category: 'Lazer', amount: 100 }, 2025), at(12, { category: 'Lazer', amount: 100 }, 2025), at(1, { category: 'Lazer', amount: 40 }, 2026)];
    const r = monthReport(input({ txs, recurring: [], year: 2026, month: 1, today: new Date(2026, 1, 3) }));
    expect(r.biggestChanges).toEqual([{ category: 'Lazer', spent: 40, usual: 100, delta: -60 }]);
  });
});

describe('monthReport bills, receivables, subscriptions, goals', () => {
  it('counts paid bills and names the missed ones', () => {
    const r = monthReport(input());
    expect(r.bills).toEqual({ paid: 3, missed: ['Ginásio'] });
  });

  it('sums what is still to receive from the month', () => {
    expect(monthReport(input()).receivablesOutstanding).toBe(40);
  });

  it('totals the yearly cost of subscriptions seen by the end of the month', () => {
    const netflix = [7, 8, 9, 10].map((m) => at(m, { description: 'Netflix', category: 'Streaming', amount: 12, date: `2026-${String(m).padStart(2, '0')}-12` }));
    const r = monthReport(input({ txs: [...HISTORY, ...OCT, ...netflix] }));
    expect(r.subscriptionsYearly).toBe(144);
  });

  it('reports each goal against the year totals', () => {
    const goal: Goal = { id: 'g1', name: 'Reserva', target: 1000, currency: 'EUR', source: 'manual', contributions: [{ date: '2026-10-01', amount: 250 }], createdAt: '2026-09-01T00:00:00.000Z' };
    const r = monthReport(input({ goals: [goal] }));
    expect(r.goals).toHaveLength(1);
    expect(r.goals[0]).toMatchObject({ current: 250, remaining: 750 });
  });
});

describe('monthReport nextMonth', () => {
  it('expects the active, non-optional lines plus the typical flexible spending', () => {
    const r = monthReport(input({ recurring: [rent, gym, salary, etf, optionalEtf, removed, inactive] }));
    // The 3 months before November are Aug 350, Sep 350 and Oct 610; their mean per calendar day, times November's 30 days.
    const flexible = ((350 / 31 + 350 / 30 + 610 / 31) / 3) * 30;
    expect(r.nextMonth.expectedIncome).toBe(3000);
    expect(r.nextMonth.expectedSpend).toBeCloseTo(730 + flexible, 1);
    expect(r.nextMonth.expectedSaldo).toBeCloseTo(3000 - 730 - flexible - 200, 1);
  });

  it('rolls December over to January and tolerates no history', () => {
    const r = monthReport(input({ txs: [at(12, { type: 'income', amount: 100, description: 'Salário' })], recurring: [salary], month: 12 }));
    expect(r.nextMonth).toEqual({ expectedIncome: 3000, expectedSpend: 0, expectedSaldo: 3000 });
  });
});
