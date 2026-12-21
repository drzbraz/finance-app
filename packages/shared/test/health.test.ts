import { describe, expect, it } from 'vitest';
import { monthHealth } from '../src/analytics/health.js';
import { DEFAULT_SETTINGS, type RecurringItem } from '../src/types.js';
import { tx } from './helpers.js';

const today = new Date(2026, 9, 15); // 15 Oct 2026
const income = (month = 10, year = 2026) => tx({ year, month, type: 'income', amount: 3000, description: 'Salário' });
const invest = (amount = 1000, month = 10, year = 2026) => tx({ year, month, type: 'investment', amount, description: 'ETF' });
const flex = (amount: number, month: number, extra = {}) => tx({ year: 2026, month, type: 'variable', amount, description: `v${month}${amount}`, category: 'Mercado', ...extra });
const rent = (extra: Partial<RecurringItem> = {}): RecurringItem => ({ key: 'fixed|Aluguel', type: 'fixed', description: 'Aluguel', expectedAmount: 500, dueDay: 25, active: true, ...extra });

const base = { budgets: [], recurring: [], settings: DEFAULT_SETTINGS, year: 2026, month: 10, today };
const codes = (h: { reasons: { code: string }[] }) => h.reasons.map((r) => r.code);

describe('monthHealth', () => {
  it('is good with bills on track and spending below the usual', () => {
    const txs = [income(), invest(), tx({ month: 10, type: 'fixed', description: 'Aluguel', amount: 100, paid: true }), flex(100, 9), flex(100, 8), flex(10, 10)];
    const h = monthHealth({ ...base, txs, recurring: [rent()] });
    expect(h.level).toBe('good');
    expect(codes(h)).toEqual(['aheadOfUsual', 'billsOnTrack']);
    // typical (100/30 + 100/31) / 2 per day * 15 = 49.19 minus 10 spent
    expect(h.reasons[0]).toEqual({ code: 'aheadOfUsual', amount: 39.19 });
  });

  it('is good with no reasons when there is nothing to praise', () => {
    expect(monthHealth({ ...base, txs: [income(), invest()] })).toEqual({ level: 'good', reasons: [] });
  });

  it('omits aheadOfUsual when spending is above the usual or outside the current month', () => {
    const over = [income(), invest(), flex(100, 9), flex(90, 10)];
    expect(codes(monthHealth({ ...base, txs: over }))).toEqual([]);
    const past = [income(9), invest(1000, 9), flex(100, 8), flex(100, 9)];
    expect(monthHealth({ ...base, txs: past, month: 9 })).toEqual({ level: 'good', reasons: [] });
  });

  it('is bad when the forecast saldo is negative', () => {
    const h = monthHealth({ ...base, txs: [income(), tx({ month: 10, type: 'fixed', amount: 3500, description: 'Casa' })] });
    expect(h.level).toBe('bad');
    expect(h.reasons).toContainEqual({ code: 'negativeForecast', saldo: -500 });
  });

  it('is bad with an overdue bill', () => {
    const h = monthHealth({ ...base, txs: [income(), invest()], recurring: [rent({ dueDay: 5 })] });
    expect(h).toEqual({ level: 'bad', reasons: [{ code: 'overdueBills', count: 1 }] });
  });

  it('billsOnTrack needs an overdue-free month with expected bills', () => {
    const h = monthHealth({ ...base, txs: [income(), invest()], recurring: [rent()] });
    expect(h).toEqual({ level: 'good', reasons: [{ code: 'billsOnTrack' }] });
  });

  it('is bad with a budget over 120%, attention between 80% and 120%', () => {
    const budgets = [{ category: 'Lazer', monthlyLimit: 100 }];
    const bad = monthHealth({ ...base, budgets, txs: [income(), invest(), flex(125, 10, { category: 'Lazer' })] });
    expect(bad).toEqual({ level: 'bad', reasons: [{ code: 'budgetOver', category: 'Lazer', pct: 1.25 }] });
    const near = monthHealth({ ...base, budgets, txs: [income(), invest(), flex(110, 10, { category: 'Lazer' })] });
    expect(near).toEqual({ level: 'attention', reasons: [{ code: 'budgetNear', category: 'Lazer', pct: 1.1 }] });
    const ok = monthHealth({ ...base, budgets, txs: [income(), invest(), flex(79, 10, { category: 'Lazer' })] });
    expect(ok.level).toBe('good');
  });

  it('is attention with a suspicious charge', () => {
    const txs = [income(), invest(), tx({ month: 10, date: '2026-10-05', description: 'Padaria', amount: 20 }), tx({ month: 10, date: '2026-10-06', description: 'Padaria', amount: 20 })];
    expect(monthHealth({ ...base, txs })).toEqual({ level: 'attention', reasons: [{ code: 'chargeAlert', count: 1 }] });
  });

  it('is attention when savings are below the target, using the projection in the current month', () => {
    const h = monthHealth({ ...base, txs: [income(), invest(300)] });
    expect(h.level).toBe('attention');
    expect(h.reasons).toEqual([{ code: 'savingsBelowTarget', rate: 0.1, target: 0.3 }]);
  });

  it('uses actual totals in other months and has no savings reason without income', () => {
    const past = monthHealth({ ...base, month: 9, txs: [income(9), invest(300, 9)] });
    expect(past.reasons).toEqual([{ code: 'savingsBelowTarget', rate: 0.1, target: 0.3 }]);
    expect(monthHealth({ ...base, txs: [] })).toEqual({ level: 'good', reasons: [] });
  });

  it('is attention with a subscription price rise, only in today\'s month', () => {
    const sub = (month: number, amount: number) => tx({ month, date: `2026-${String(month).padStart(2, '0')}-05`, description: 'Netflix', amount, category: 'Lazer' });
    const txs = [income(), invest(), sub(5, 10), sub(6, 10), sub(7, 10), sub(8, 10), sub(9, 10), sub(10, 14)];
    const h = monthHealth({ ...base, txs });
    expect(h.reasons).toContainEqual({ code: 'priceRise', count: 1 });
    const other = monthHealth({ ...base, month: 9, txs: [income(9), invest(1000, 9), ...txs.filter((t) => t.month === 9)] });
    expect(codes(other)).not.toContain('priceRise');
  });

  it('bad beats attention and lists bad reasons first, then attention', () => {
    const budgets = [{ category: 'Lazer', monthlyLimit: 100 }, { category: 'Mercado', monthlyLimit: 100 }];
    const txs = [income(), invest(300), flex(130, 10, { category: 'Lazer' }), flex(90, 10, { category: 'Mercado' })];
    const h = monthHealth({ ...base, budgets, txs, recurring: [rent({ dueDay: 5 })] });
    expect(h.level).toBe('bad');
    expect(codes(h)).toEqual(['overdueBills', 'budgetOver', 'budgetNear', 'savingsBelowTarget']);
  });

  it('uses last year as history for January and ignores it for the budgets', () => {
    const jan = new Date(2026, 0, 15);
    const prev = [{ ...flex(310, 12), year: 2025 }];
    const txs = [income(1), invest(1000, 1), flex(10, 1)];
    const h = monthHealth({ ...base, month: 1, today: jan, txs, prevYearTxs: prev });
    expect(h.reasons[0]).toMatchObject({ code: 'aheadOfUsual' });
    // Without the history there is no typical month.
    expect(codes(monthHealth({ ...base, month: 1, today: jan, txs }))).toEqual([]);
  });

  it('works with the viewed year only (no prevYearTxs)', () => {
    expect(monthHealth({ ...base, txs: [income(), invest()] }).level).toBe('good');
  });
});
