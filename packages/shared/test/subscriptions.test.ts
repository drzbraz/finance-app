import { describe, expect, it } from 'vitest';
import { findSubscriptions } from '../src/analytics/subscriptions.js';
import type { RecurringItem, Transaction } from '../src/types.js';
import { tx } from './helpers.js';

const TODAY = new Date(2026, 11, 20); // 2026-12-20
const none: RecurringItem[] = [];

/** One Netflix-style charge in a given month of 2026. */
const charge = (month: number, amount = 13.99, extra: Partial<Transaction> = {}) =>
  tx({ month, amount, description: 'Netflix', category: 'Lazer', date: `2026-${String(month).padStart(2, '0')}-05`, ...extra });

describe('findSubscriptions', () => {
  it('finds a monthly charge seen 4 of 6 months', () => {
    const r = findSubscriptions([charge(7), charge(9), charge(10), charge(11)], none, TODAY);
    expect(r.items).toHaveLength(1);
    const s = r.items[0]!;
    expect(s.key).toBe('netflix');
    expect(s.label).toBe('Netflix');
    expect(s.category).toBe('Lazer');
    expect(s.monthly).toBe(13.99);
    expect(s.yearly).toBe(167.88);
    expect(s.months).toBe(4);
    expect(s.lastSeen).toBe('2026-11');
    expect(s.usualDay).toBe(5);
    expect(s.transactionIds).toHaveLength(4);
    expect(r.yearlyTotal).toBe(167.88);
  });

  it('price rise stays one item', () => {
    const r = findSubscriptions([charge(8), charge(9), charge(10), charge(11), charge(12, 15.99)], none, TODAY);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]!.priceRise).toEqual({ from: 13.99, to: 15.99 });
    expect(r.items[0]!.monthly).toBe(15.99);
  });

  it('no price rise for a small change', () => {
    const r = findSubscriptions([charge(8), charge(9), charge(10), charge(11, 14.3)], none, TODAY);
    expect(r.items[0]!.priceRise).toBeUndefined();
  });

  it('ignores a key already registered as a bill', () => {
    const txs = [charge(8), charge(9), charge(10)];
    const rec = (removed?: boolean): RecurringItem[] => [{ key: 'k', type: 'fixed', description: 'NETFLIX 12/11', active: true, removed } as RecurringItem];
    expect(findSubscriptions(txs, rec(), TODAY).items).toHaveLength(0);
    expect(findSubscriptions(txs, rec(true), TODAY).items).toHaveLength(1);
  });

  it('two charges in one month gives duplicateMonth', () => {
    const r = findSubscriptions([charge(8), charge(9), charge(10), charge(11), charge(11)], none, TODAY);
    expect(r.items[0]!.duplicateMonth).toBe('2026-11');
  });

  it('a steady twice-monthly charge is not a duplicate', () => {
    const txs = [8, 9, 10, 11].flatMap((m) => [charge(m), charge(m, 13.99, { date: `2026-${m}-20` })]);
    const r = findSubscriptions(txs, none, TODAY);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]!.duplicateMonth).toBeUndefined();
  });

  it('a one-off double month among single months is still flagged', () => {
    const r = findSubscriptions([charge(7), charge(8), charge(9), charge(10), charge(10), charge(11)], none, TODAY);
    expect(r.items[0]!.duplicateMonth).toBe('2026-10');
  });

  it('stopped when past usual day + 7 and not seen this month', () => {
    const txs = [charge(8), charge(9), charge(10), charge(11)];
    expect(findSubscriptions(txs, none, TODAY).items[0]!.stopped).toBe(true);
    expect(findSubscriptions(txs, none, new Date(2026, 11, 12)).items[0]!.stopped).toBe(false); // 12 is not > 12
    expect(findSubscriptions([...txs, charge(12)], none, TODAY).items[0]!.stopped).toBe(false);
  });

  it('is not stopped when usualDay is null', () => {
    const txs = [8, 9, 10, 11].map((m) => charge(m, 13.99, { date: undefined }));
    const s = findSubscriptions(txs, none, TODAY).items[0]!;
    expect(s.usualDay).toBeNull();
    expect(s.stopped).toBe(false);
  });

  it('ignores dates read from a spreadsheet for usualDay', () => {
    const txs = [8, 9, 10, 11].map((m) => charge(m, 13.99, { source: { sheet: 's', cell: 'A1' } as never }));
    expect(findSubscriptions(txs, none, TODAY).items[0]!.usualDay).toBeNull();
  });

  it('isNew only in the first month it qualifies', () => {
    const txs = [charge(9), charge(10), charge(11)];
    // qualifies in December (Jun-Nov: 3 months) but not at end of November (Jun-Oct: 2 months)
    expect(findSubscriptions(txs, none, TODAY).items[0]!.isNew).toBe(true);
    expect(findSubscriptions([charge(8), ...txs], none, TODAY).items[0]!.isNew).toBe(false);
  });

  it('ignores deleted entries; uses split amount (my share)', () => {
    const split = { people: 2, total: 20, } as never;
    const txs = [charge(8, 10, { split }), charge(9, 10, { split }), charge(10, 10, { split }), charge(11, 99, { deleted: true })];
    const r = findSubscriptions(txs, none, TODAY);
    expect(r.items[0]!.monthly).toBe(10);
    expect(r.items[0]!.lastSeen).toBe('2026-10');
    expect(r.items[0]!.transactionIds).toHaveLength(3);
  });

  it('only flexible types count and empty keys are skipped', () => {
    const fixed = [8, 9, 10].map((m) => charge(m, 13.99, { type: 'fixed' }));
    const nokey = [8, 9, 10].map((m) => charge(m, 5, { description: '12-11-2026' }));
    expect(findSubscriptions([...fixed, ...nokey], none, TODAY).items).toHaveLength(0);
  });

  it('works with a single year', () => {
    const r = findSubscriptions([charge(1), charge(2)], none, new Date(2026, 2, 20));
    expect(r).toEqual({ items: [], yearlyTotal: 0 });
  });

  it('crosses the year boundary', () => {
    const txs = [
      charge(11, 9.99, { year: 2025, date: '2025-11-03' }),
      charge(12, 9.99, { year: 2025, date: '2025-12-03' }),
      charge(1, 9.99, { date: '2026-01-03' }),
    ];
    const r = findSubscriptions(txs, none, new Date(2026, 1, 10));
    expect(r.items).toHaveLength(1);
    expect(r.items[0]!.transactionIds).toHaveLength(1); // only this year's
  });

  it('2 of 6 months is not a subscription', () => {
    expect(findSubscriptions([charge(10), charge(11)], none, TODAY).items).toHaveLength(0);
  });

  it('amounts 30% apart are not one subscription', () => {
    const txs = [charge(8, 10), charge(9, 13), charge(10, 10), charge(11, 13)];
    expect(findSubscriptions(txs, none, TODAY).items).toHaveLength(0);
  });

  it('sorts by yearly desc and totals', () => {
    const big = [8, 9, 10].map((m) => charge(m, 50, { description: 'Gym' }));
    const r = findSubscriptions([...[8, 9, 10].map((m) => charge(m)), ...big], none, TODAY);
    expect(r.items.map((i) => i.key)).toEqual(['gym', 'netflix']);
    expect(r.yearlyTotal).toBe(767.88);
  });

  it('falls back to month then id order without dates; ignores non-positive amounts', () => {
    const txs = [8, 9, 10, 11].map((m) => charge(m, m === 11 ? 20 : 13.99, { date: undefined }));
    txs.push(charge(7, -5, { date: undefined }));
    const s = findSubscriptions(txs, none, TODAY).items[0]!;
    expect(s.monthly).toBe(20);
    expect(s.priceRise).toEqual({ from: 13.99, to: 20 });
    expect(s.months).toBe(4);
  });

  it('latest within a month goes by real date', () => {
    const txs = [charge(8), charge(9), charge(10), charge(11, 13.99, { date: '2026-11-20' }), charge(11, 14.5, { date: '2026-11-02' })];
    expect(findSubscriptions(txs, none, TODAY).items[0]!.monthly).toBe(13.99);
  });

  describe('priceRise thresholds', () => {
    const rise = (from: number, to: number) =>
      findSubscriptions([charge(8, from), charge(9, from), charge(10, from), charge(11, to)], none, TODAY).items[0]!.priceRise;
    it('needs 5% as well as 1 euro: 5.00 to 5.40 is not a rise', () => expect(rise(5, 5.4)).toBeUndefined());
    it('needs 1 euro as well as 5%: 50 to 51 is not a rise', () => expect(rise(50, 51)).toBeUndefined());
    it('exactly at both thresholds counts: 20 to 21', () => expect(rise(20, 21)).toEqual({ from: 20, to: 21 }));
  });

  it('priceRise compares with the latest charge of an earlier month, not a same-month duplicate', () => {
    const txs = [charge(8), charge(9), charge(10), charge(11, 12.5, { date: '2026-11-02' }), charge(11, 13.99, { date: '2026-11-20' })];
    const s = findSubscriptions(txs, none, TODAY).items[0]!;
    expect(s.duplicateMonth).toBe('2026-11');
    expect(s.priceRise).toBeUndefined();
  });

  it('does not list refunds in transactionIds', () => {
    const refund = charge(11, -5);
    const s = findSubscriptions([charge(8), charge(9), charge(10), refund], none, TODAY).items[0]!;
    expect(s.transactionIds).toHaveLength(3);
    expect(s.transactionIds).not.toContain(refund.id);
  });

  it('in January the window is the 6 months of last year, and isNew looks at December', () => {
    const jan = new Date(2027, 0, 10);
    const old = (m: number) => charge(m, 13.99, { year: 2026, date: `2026-${m}-05` });
    const three = [old(10), old(11), old(12)];
    const r = findSubscriptions([...three, charge(1, 13.99, { year: 2027, date: '2027-01-05' })], none, jan);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]!.isNew).toBe(true); // at end of December only Oct+Nov were in the window
    expect(r.items[0]!.transactionIds).toHaveLength(1); // 2027 only
    expect(findSubscriptions([old(9), ...three], none, jan).items[0]!.isNew).toBe(false);
    // June is outside the window (Jul-Dec)
    expect(findSubscriptions([old(6), old(9), old(10)], none, jan).items).toHaveLength(0);
  });
});
