import { describe, expect, it } from 'vitest';
import { evaluateWatches } from '../src/analytics/watches.js';
import type { Watch } from '../src/types.js';
import { tx } from './helpers.js';

const watch = (overrides: Partial<Watch> = {}): Watch => ({
  id: 'w',
  name: 'Vigia',
  target: { kind: 'category', value: 'Delivery' },
  period: 'month',
  condition: { kind: 'anyCharge' },
  active: true,
  createdAt: 'x',
  ...overrides,
});
const day = (date: string, extra = {}) => {
  const [y, m] = date.split('-').map(Number);
  return tx({ category: 'Delivery', date, year: y, month: m, ...extra });
};
const today = (y: number, m: number, d: number) => new Date(y, m - 1, d);

describe('evaluateWatches targets', () => {
  const now = today(2026, 6, 15);
  it('matches a category, treating an empty one as Outros', () => {
    const txs = [day('2026-06-02', { id: 'a' }), day('2026-06-03', { id: 'b', category: '' }), day('2026-06-04', { id: 'c', category: 'Mercado' })];
    expect(evaluateWatches([watch()], txs, now)[0]).toMatchObject({ transactionIds: ['a'], spent: 10 });
    const outros = evaluateWatches([watch({ target: { kind: 'category', value: 'Outros' } })], txs, now);
    expect(outros[0]!.transactionIds).toEqual(['b']);
  });

  it('matches a tag ignoring case and accents', () => {
    const txs = [day('2026-06-02', { id: 'a', tags: ['Café'] }), day('2026-06-03', { id: 'b', tags: ['x'] })];
    const hits = evaluateWatches([watch({ target: { kind: 'tag', value: 'cafe' } })], txs, now);
    expect(hits[0]!.transactionIds).toEqual(['a']);
  });

  it('matches text by description key; an empty key never matches', () => {
    const txs = [day('2026-06-02', { id: 'a', description: 'NETFLIX.COM 12/11 *4821' }), day('2026-06-03', { id: 'b', description: '12-11-2026' })];
    expect(evaluateWatches([watch({ target: { kind: 'text', value: 'netflix' } })], txs, now)[0]!.transactionIds).toEqual(['a']);
    expect(evaluateWatches([watch({ target: { kind: 'text', value: '123' } })], txs, now)).toEqual([]);
  });

  it('counts only non-deleted expenses with an amount above zero', () => {
    const txs = [
      day('2026-06-02', { id: 'a' }),
      day('2026-06-02', { id: 'inc', type: 'income' }),
      day('2026-06-02', { id: 'inv', type: 'investment' }),
      day('2026-06-02', { id: 'del', deleted: true }),
      day('2026-06-02', { id: 'zero', amount: 0 }),
      day('2026-06-02', { id: 'fx', type: 'fixed' }),
      day('2026-06-02', { id: 'ad', type: 'additional' }),
    ];
    expect(evaluateWatches([watch()], txs, now)[0]!.transactionIds).toEqual(['a', 'fx', 'ad']);
  });

  it('ignores inactive watches', () => {
    expect(evaluateWatches([watch({ active: false })], [day('2026-06-02')], now)).toEqual([]);
  });
});

describe('evaluateWatches over', () => {
  const now = today(2026, 6, 15);
  const over = (amount: number) => watch({ condition: { kind: 'over', amount } });
  it('hits only when spent is strictly above the amount', () => {
    const txs = [day('2026-06-02', { amount: 40.1 }), day('2026-06-03', { amount: 39.9 })];
    expect(evaluateWatches([over(80)], txs, now)).toEqual([]);
    expect(evaluateWatches([over(80.01)], txs, now)).toEqual([]);
    expect(evaluateWatches([over(79)], txs, now)[0]).toMatchObject({ spent: 80, limit: 79 });
  });
  it('rounds the sum to cents', () => {
    expect(evaluateWatches([over(0.2)], [day('2026-06-02', { amount: 0.1 }), day('2026-06-03', { amount: 0.2 })], now)[0]!.spent).toBe(0.3);
  });
});

describe('evaluateWatches periods', () => {
  it('week is Monday to Sunday: Sunday still belongs to the week that began on Monday', () => {
    const txs = [day('2026-06-14', { id: 'prevSun' }), day('2026-06-15', { id: 'mon' }), day('2026-06-21', { id: 'sun' }), day('2026-06-22', { id: 'nextMon' })];
    const week = watch({ period: 'week' });
    expect(evaluateWatches([week], txs, today(2026, 6, 21))[0]!.transactionIds).toEqual(['mon', 'sun']);
    expect(evaluateWatches([week], txs, today(2026, 6, 15))[0]!.transactionIds).toEqual(['mon', 'sun']);
    expect(evaluateWatches([week], txs, today(2026, 6, 14))[0]!.transactionIds).toEqual(['prevSun']);
    expect(evaluateWatches([week], txs, today(2026, 6, 22))[0]!.transactionIds).toEqual(['nextMon']);
  });

  it('week crosses the year boundary and ignores entries without a date', () => {
    const txs = [day('2026-12-30', { id: 'a' }), day('2027-01-02', { id: 'b', year: 2027, month: 1 }), tx({ id: 'nodate', category: 'Delivery', year: 2027, month: 1 })];
    expect(evaluateWatches([watch({ period: 'week' })], txs, today(2027, 1, 1))[0]!.transactionIds).toEqual(['a', 'b']);
  });

  it('month is the calendar month', () => {
    const txs = [day('2026-05-31', { id: 'may' }), day('2026-06-01', { id: 'jun' }), tx({ id: 'nodate', category: 'Delivery', month: 6 }), day('2026-07-01', { id: 'jul' })];
    expect(evaluateWatches([watch()], txs, today(2026, 6, 30))[0]!.transactionIds).toEqual(['jun', 'nodate']);
  });

  it('year is the calendar year', () => {
    const txs = [day('2025-12-31', { id: 'old' }), day('2026-01-01', { id: 'a' }), day('2026-12-31', { id: 'b' })];
    expect(evaluateWatches([watch({ period: 'year' })], txs, today(2026, 6, 1))[0]!.transactionIds).toEqual(['a', 'b']);
  });
});

describe('evaluateWatches aboveUsual', () => {
  const above = (ratio: number, period: Watch['period'] = 'month') => watch({ period, condition: { kind: 'aboveUsual', ratio } });
  const now = today(2026, 6, 15);

  it('compares with the mean of the previous 3 months, zeros counting', () => {
    const txs = [day('2026-03-05', { amount: 30 }), day('2026-06-05', { amount: 31 })];
    // usual = (30 + 0 + 0) / 3 = 10; 31 > 10 * 3
    expect(evaluateWatches([above(3)], txs, now)[0]).toMatchObject({ spent: 31, usual: 10 });
    expect(evaluateWatches([above(3.1)], txs, now)).toEqual([]);
  });

  it('needs a usual above zero and spent strictly above usual x ratio', () => {
    expect(evaluateWatches([above(1)], [day('2026-06-05', { amount: 50 })], now)).toEqual([]);
    const equal = [day('2026-05-05', { amount: 30 }), day('2026-06-05', { amount: 10 })];
    expect(evaluateWatches([above(1)], equal, now)).toEqual([]);
  });

  it('crosses the year boundary for months', () => {
    const txs = [day('2025-10-05', { amount: 30 }), day('2025-11-05', { amount: 30 }), day('2025-12-05', { amount: 30 }), day('2026-01-05', { amount: 50 }), day('2025-09-05', { amount: 999 })];
    expect(evaluateWatches([above(1.5)], txs, today(2026, 1, 20))[0]).toMatchObject({ spent: 50, usual: 30 });
  });

  it('uses the previous 3 weeks and the previous 3 years', () => {
    const weeks = [day('2026-06-01', { amount: 10 }), day('2026-06-08', { amount: 20 }), day('2026-06-15', { amount: 100 }), day('2026-05-25', { amount: 30 }), day('2026-05-18', { amount: 999 })];
    expect(evaluateWatches([above(2, 'week')], weeks, today(2026, 6, 17))[0]).toMatchObject({ spent: 100, usual: 20 });
    const years = [day('2025-02-01', { amount: 100 }), day('2024-02-01', { amount: 100 }), day('2023-02-01', { amount: 100 }), day('2022-02-01', { amount: 999 }), day('2026-02-01', { amount: 250 })];
    expect(evaluateWatches([above(2, 'year')], years, today(2026, 6, 1))[0]).toMatchObject({ spent: 250, usual: 100 });
  });

  it('averages only the periods the given entries cover (a yearly watch with 2 years of data compares with last year)', () => {
    const years = [day('2025-02-01', { amount: 100 }), day('2026-02-01', { amount: 250 })];
    // usual = 100 (not 100 / 3); 250 > 100 * 2
    expect(evaluateWatches([above(2, 'year')], years, today(2026, 6, 1))[0]).toMatchObject({ spent: 250, usual: 100 });
  });

  it('a month watch with one earlier month of history uses that month', () => {
    const txs = [day('2026-05-05', { amount: 20 }), day('2026-06-05', { amount: 50 })];
    expect(evaluateWatches([above(2)], txs, now)[0]).toMatchObject({ spent: 50, usual: 20 });
  });

  it('never hits without an earlier period in the data', () => {
    expect(evaluateWatches([above(1, 'year')], [day('2026-02-01', { amount: 250 })], today(2026, 6, 1))).toEqual([]);
  });
});

describe('evaluateWatches weekly dates', () => {
  it('ignores spreadsheet entries (a date with a source) in weekly watches', () => {
    const sheet = day('2026-06-16', { id: 's', source: { sheet: 'Junho', cell: 'E5' } });
    const real = day('2026-06-17', { id: 'r' });
    const w = watch({ period: 'week' });
    expect(evaluateWatches([w], [sheet], today(2026, 6, 17))).toEqual([]);
    expect(evaluateWatches([w], [sheet, real], today(2026, 6, 17))[0]!.transactionIds).toEqual(['r']);
  });
});
