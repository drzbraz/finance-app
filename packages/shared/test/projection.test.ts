import { describe, expect, it } from 'vitest';
import { projectPatrimony } from '../src/analytics/projection.js';
import { DEFAULT_SETTINGS } from '../src/types.js';
import { tx } from './helpers.js';

const today = new Date(2026, 9, 15); // Oct 2026
const settings = { ...DEFAULT_SETTINGS, eurBrlRate: 5, patrimonyBR: 5000, patrimonyEU: 1000, goalBRL: 0 };
const base = { settings, txs: [], today, months: 12 as const };
// A month with income 3000, expenses 2000 and 500 invested: contribution 1000.
const month = (m: number, year = 2026) => [
  tx({ year, month: m, type: 'income', amount: 3000 }),
  tx({ year, month: m, type: 'fixed', amount: 1500 }),
  tx({ year, month: m, type: 'variable', amount: 500 }),
  tx({ year, month: m, type: 'investment', amount: 500 }),
];

describe('projectPatrimony', () => {
  it('starts today, with BR converted at the rate, and has one point per month', () => {
    const p = projectPatrimony(base);
    expect(p.start).toEqual({ month: '2026-10', totalEUR: 2000, brEUR: 1000, euEUR: 1000 });
    expect(p.points).toHaveLength(12);
    expect(p.points[0].month).toBe('2026-11');
    expect(p.points[2].month).toBe('2027-01');
    expect(p.points[11].month).toBe('2027-10');
    expect(p.monthlyContribution).toBe(0);
    expect(p.goalReachedAt).toBeNull();
  });

  it('grows linearly with 0% return', () => {
    const p = projectPatrimony({ ...base, txs: [...month(9), ...month(8)], months: 24 });
    expect(p.monthlyContribution).toBe(1000);
    expect(p.points[0]).toMatchObject({ totalEUR: 3000, brEUR: 1000, euEUR: 2000 });
    expect(p.points[23]).toMatchObject({ month: '2028-10', totalEUR: 26000, euEUR: 25000 });
  });

  it('adds extraMonthly to the contribution', () => {
    const p = projectPatrimony({ ...base, txs: month(9), extraMonthly: 100 });
    expect(p.monthlyContribution).toBe(1100);
    expect(p.points[0].euEUR).toBe(2100);
  });

  it('compounds a 5% annual return on both parts', () => {
    const g = 1.05 ** (1 / 12) - 1;
    const p = projectPatrimony({ ...base, txs: month(9), annualReturn: 0.05 });
    expect(p.points[0].brEUR).toBeCloseTo(1000 * (1 + g), 2);
    expect(p.points[0].euEUR).toBeCloseTo(1000 * (1 + g) + 1000, 2);
    // After a year the BR part has grown by exactly 5%.
    expect(p.points[11].brEUR).toBe(1050);
    let eu = 1000;
    for (let i = 0; i < 12; i++) eu = eu * (1 + g) + 1000;
    expect(p.points[11].euEUR).toBe(Math.round(eu * 100) / 100);
  });

  it('finds the month the goal is reached', () => {
    const goalSettings = { ...settings, goalBRL: 20000 }; // 4000 EUR
    const p = projectPatrimony({ ...base, settings: goalSettings, txs: month(9) });
    expect(p.goalReachedAt).toBe('2026-12'); // 2000 + 1000 * 2
    expect(projectPatrimony({ ...base, settings: goalSettings }).goalReachedAt).toBeNull();
  });

  it('reports the start month when the goal is already reached', () => {
    const p = projectPatrimony({ ...base, settings: { ...settings, goalBRL: 5000 } });
    expect(p.goalReachedAt).toBe('2026-10');
  });

  it('allows a negative contribution', () => {
    const p = projectPatrimony({ ...base, txs: [tx({ year: 2026, month: 9, type: 'fixed', amount: 300 })] });
    expect(p.monthlyContribution).toBe(-300);
    expect(p.points[0].totalEUR).toBe(1700);
  });

  it('uses only the last 6 months with data, skipping deleted entries, today and gaps', () => {
    const txs = [
      tx({ year: 2026, month: 10, type: 'income', amount: 99999 }), // today's month does not count
      ...month(9), ...month(8), ...month(7), ...month(6), ...month(5),
      tx({ year: 2026, month: 2, type: 'income', amount: 1600 }), // gap: March and April empty; the 6th month
      tx({ year: 2026, month: 1, type: 'income', amount: 100000 }), // the 7th: ignored
      tx({ year: 2026, month: 9, type: 'income', amount: 9999, deleted: true }),
    ];
    // (5 * 1000 + 1600) / 6
    expect(projectPatrimony({ ...base, txs }).monthlyContribution).toBe(1100);
  });

  it('survives a return of -100% or worse', () => {
    const p = projectPatrimony({ ...base, txs: month(9), annualReturn: -1.5 });
    expect(Number.isFinite(p.points[11].totalEUR)).toBe(true);
    expect(p.points[11].brEUR).toBeCloseTo(10, 1); // floored at -99%: 1000 * 0.01
  });

  it('looks across the year boundary', () => {
    const t = new Date(2027, 0, 10);
    const p = projectPatrimony({ ...base, today: t, txs: [...month(12, 2026), ...month(11, 2026), tx({ year: 2027, month: 1, type: 'income', amount: 5000 })] });
    expect(p.monthlyContribution).toBe(1000);
    expect(p.start.month).toBe('2027-01');
    expect(p.points[0].month).toBe('2027-02');
    expect(p.points[11].month).toBe('2028-01');
  });

  it('applies the rate override to the start, the split and the goal', () => {
    const p = projectPatrimony({ ...base, settings: { ...settings, goalBRL: 20000 }, rate: 10 });
    expect(p.start).toEqual({ month: '2026-10', totalEUR: 1500, brEUR: 500, euEUR: 1000 });
    expect(projectPatrimony({ ...base, settings: { ...settings, goalBRL: 20000 }, rate: 10, txs: month(9) }).goalReachedAt).toBe('2026-11'); // goal 2000 EUR (4000 at the default rate): 1500 + 1000
  });
});
