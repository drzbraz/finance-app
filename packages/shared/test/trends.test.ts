import { describe, expect, it } from 'vitest';
import { trends } from '../src/analytics/trends.js';
import { tx } from './helpers.js';

const cat = (category: string, month: number, amount: number, year = 2026, extra = {}) =>
  tx({ category, month, amount, year, type: 'variable', ...extra });
const series = (category: string, amounts: number[], startMonth = 1, year = 2026) =>
  amounts.map((a, i) => cat(category, startMonth + i, a, year));
const today = (m: number, d: number, y = 2026) => new Date(y, m - 1, d);

describe('trends rising', () => {
  it('flags 3 consecutive rises of 10% or more', () => {
    const r = trends(series('Delivery', [100, 120, 144, 173]), [], 2026, 4, today(6, 15));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ category: 'Delivery', kind: 'rising', months: 3, lastMonth: 173 });
    expect(r[0].growth).toBeCloseTo(0.2, 2);
  });

  it('does not flag only 2 rises', () => {
    expect(trends(series('Delivery', [100, 90, 120, 150]), [], 2026, 4, today(6, 15))).toEqual([]);
  });

  it('does not flag a last month below 40 euros', () => {
    expect(trends(series('Delivery', [10, 15, 22, 35]), [], 2026, 4, today(6, 15))).toEqual([]);
  });

  it('does not flag a mean growth below 10%', () => {
    expect(trends(series('Delivery', [100, 105, 110, 116]), [], 2026, 4, today(6, 15))).toEqual([]);
  });

  it('ignores fixed categories and deleted entries', () => {
    const fixed = series('Aluguel', [100, 120, 144, 173]).map((t) => ({ ...t, type: 'fixed' as const }));
    expect(trends(fixed, [], 2026, 4, today(6, 15))).toEqual([]);
    const del = series('Delivery', [100, 120, 144, 173]);
    del[3] = { ...del[3], deleted: true };
    expect(trends(del, [], 2026, 4, today(6, 15))).toEqual([]);
  });

  it('counts a longer streak whole and requires the first month to be above zero', () => {
    const r = trends(series('Lazer', [100, 120, 150, 190, 240]), [], 2026, 5, today(8, 1));
    expect(r[0].months).toBe(4);
    expect(trends(series('Lazer', [0, 120, 150, 190]), [], 2026, 4, today(8, 1))).toEqual([]);
  });

  it('uses the previous month as last complete month while viewing the current month', () => {
    const txs = [...series('Delivery', [100, 120, 144, 173]), cat('Delivery', 5, 10)];
    const r = trends(txs, [], 2026, 5, today(5, 20));
    expect(r[0]).toMatchObject({ kind: 'rising', lastMonth: 173 });
  });

  it('stops the streak at a break in the middle of the history', () => {
    expect(trends(series('Delivery', [100, 120, 144, 100, 130, 160]), [], 2026, 6, today(8, 1))).toEqual([]);
  });

  it('counts a category-less variable entry under Outros', () => {
    const r = trends(series('', [100, 120, 144, 173]), [], 2026, 4, today(6, 15));
    expect(r[0]).toMatchObject({ category: 'Outros', kind: 'rising' });
  });

  it('sorts rising by growth desc', () => {
    const txs = [...series('A', [100, 115, 132, 152]), ...series('B', [100, 130, 169, 220])];
    expect(trends(txs, [], 2026, 4, today(6, 15)).map((t) => t.category)).toEqual(['B', 'A']);
  });

  it('works across the year boundary', () => {
    const txs = [...series('Delivery', [100, 120, 144], 10, 2026).slice(0, 3), cat('Delivery', 1, 173, 2027)];
    const fixed = [cat('Delivery', 11, 120, 2026), cat('Delivery', 12, 144, 2026)];
    const r = trends([cat('Delivery', 10, 100, 2026), ...fixed, txs[3]], [], 2027, 1, today(3, 5, 2027));
    expect(r[0]).toMatchObject({ kind: 'rising', months: 3, lastMonth: 173 });
  });

  it('works within a single year of data', () => {
    expect(trends(series('Delivery', [100, 120, 144, 173]), [], 2026, 4, today(6, 15))).toHaveLength(1);
    expect(trends([], [], 2026, 4, today(6, 15))).toEqual([]);
  });
});

describe('trends willExceed', () => {
  it('flags by pace this month', () => {
    // 15 days into a 30-day month, spent 60 of 100: pace 120 > 100
    const r = trends([cat('Lazer', 6, 60)], [{ category: 'Lazer', monthlyLimit: 100 }], 2026, 6, today(6, 15));
    expect(r).toEqual([{ category: 'Lazer', kind: 'willExceed', projected: 120, limit: 100, inMonths: 0 }]);
  });

  it('does not project the pace on the first days of the month from a small charge', () => {
    expect(trends([cat('Lazer', 6, 4)], [{ category: 'Lazer', monthlyLimit: 100 }], 2026, 6, today(6, 1))).toEqual([]);
    expect(trends([cat('Lazer', 6, 4)], [{ category: 'Lazer', monthlyLimit: 100 }], 2026, 6, today(6, 6))).toEqual([]);
  });

  it('projects the pace early in the month once half the limit is spent, or from day 7', () => {
    const b = [{ category: 'Lazer', monthlyLimit: 100 }];
    expect(trends([cat('Lazer', 6, 60)], b, 2026, 6, today(6, 1))).toHaveLength(1);
    expect(trends([cat('Lazer', 6, 30)], b, 2026, 6, today(6, 7))).toHaveLength(1);
  });

  it('does not flag when on pace', () => {
    expect(trends([cat('Lazer', 6, 40)], [{ category: 'Lazer', monthlyLimit: 100 }], 2026, 6, today(6, 15))).toEqual([]);
  });

  it('does not flag when already exceeded', () => {
    expect(trends([cat('Lazer', 6, 150)], [{ category: 'Lazer', monthlyLimit: 100 }], 2026, 6, today(6, 15))).toEqual([]);
  });

  it('does not use pace when viewing a past month', () => {
    expect(trends([cat('Lazer', 5, 90)], [{ category: 'Lazer', monthlyLimit: 100 }], 2026, 5, today(6, 15))).toEqual([]);
  });

  it('flags in 2 months from growth', () => {
    const txs = series('Delivery', [100, 120, 144, 173]);
    // last month 173, growth 0.2: 207.6, 249.1 -> limit 230 exceeded at n=2
    const r = trends(txs, [{ category: 'Delivery', monthlyLimit: 230 }], 2026, 4, today(6, 15));
    expect(r.map((t) => t.kind)).toEqual(['willExceed', 'rising']);
    expect(r[0]).toMatchObject({ category: 'Delivery', inMonths: 2, limit: 230 });
    expect(r[0].projected).toBeCloseTo(249.31, 1);
  });

  it('does not project growth when last month is already above the limit or nothing exceeds in 6 months', () => {
    const txs = series('Delivery', [100, 120, 144, 173]);
    expect(trends(txs, [{ category: 'Delivery', monthlyLimit: 150 }], 2026, 4, today(6, 15)).map((t) => t.kind)).toEqual(['rising']);
    expect(trends(txs, [{ category: 'Delivery', monthlyLimit: 5000 }], 2026, 4, today(6, 15)).map((t) => t.kind)).toEqual(['rising']);
  });

  it('does not project growth when this month is already over the limit', () => {
    const txs = [...series('Delivery', [100, 120, 144, 173]), cat('Delivery', 5, 300)];
    const r = trends(txs, [{ category: 'Delivery', monthlyLimit: 230 }], 2026, 5, today(5, 20));
    expect(r.map((t) => t.kind)).toEqual(['rising']);
  });

  it('orders willExceed first by inMonths', () => {
    const txs = [...series('A', [100, 120, 144, 173]), cat('A', 5, 10), cat('B', 5, 90)];
    const r = trends(txs, [{ category: 'A', monthlyLimit: 230 }, { category: 'B', monthlyLimit: 100 }], 2026, 5, today(5, 15));
    expect(r.map((t) => `${t.category}:${t.kind}`)).toEqual(['B:willExceed', 'A:willExceed', 'A:rising']);
  });

  it('budgets use only the selected year', () => {
    const txs = [cat('Lazer', 6, 500, 2025), cat('Lazer', 6, 40, 2026)];
    expect(trends(txs, [{ category: 'Lazer', monthlyLimit: 100 }], 2026, 6, today(6, 15))).toEqual([]);
  });
});
