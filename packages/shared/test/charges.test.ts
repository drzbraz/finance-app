import { describe, expect, it } from 'vitest';
import { chargeAlerts, CHARGE_THRESHOLDS } from '../src/analytics/charges.js';
import { tx } from './helpers.js';

const hist = (amounts: number[], desc = 'Mercado Alfa') =>
  amounts.map((amount, i) => tx({ month: i + 1, amount, description: desc, date: `2026-0${i + 1}-10` }));

describe('chargeAlerts', () => {
  it('exposes the thresholds', () => {
    expect(CHARGE_THRESHOLDS.spikeRatio).toBe(2.5);
  });

  it('flags a double charge once, on the later one', () => {
    const a = tx({ month: 5, amount: 40, description: 'Cafe Sol', date: '2026-05-10' });
    const b = tx({ month: 5, amount: 40, description: 'Cafe Sol', date: '2026-05-12' });
    const r = chargeAlerts([b, a], 2026, 5).filter((x) => x.kind === 'double');
    expect(r).toEqual([{ kind: 'double', transactionId: b.id, otherId: a.id, amount: 40, label: 'Cafe Sol' }]);
  });

  it('flags a double across the month boundary, reported in the later month only', () => {
    const a = tx({ month: 4, amount: 40, description: 'Cafe Sol', date: '2026-04-30' });
    const b = tx({ month: 5, amount: 40, description: 'Cafe Sol', date: '2026-05-02' });
    expect(chargeAlerts([a, b], 2026, 5).filter((x) => x.kind === 'double').map((x) => x.transactionId)).toEqual([b.id]);
    expect(chargeAlerts([a, b], 2026, 4).filter((x) => x.kind === 'double')).toEqual([]);
  });

  it('ignores a pair 4 days apart, different amounts, or sheet-sourced', () => {
    const mk = (d1: string, d2: string, a2 = 40, extra = {}) => [
      tx({ month: 5, amount: 40, description: 'Cafe Sol', date: d1 }),
      tx({ month: 5, amount: a2, description: 'Cafe Sol', date: d2, ...extra }),
    ];
    const only = (txs: ReturnType<typeof mk>) => chargeAlerts(txs, 2026, 5).filter((x) => x.kind === 'double');
    expect(only(mk('2026-05-10', '2026-05-14'))).toEqual([]);
    expect(only(mk('2026-05-10', '2026-05-12', 40.5))).toEqual([]);
    expect(only(mk('2026-05-10', '2026-05-12', 40, { source: 'sheet' }))).toHaveLength(0);
    expect(only(mk('2026-05-10', '2026-05-13'))).toHaveLength(1);
  });

  it('flags a spike at 2.5x median and not at 2.49x', () => {
    const h = hist([40, 40, 40, 40]);
    const hit = tx({ month: 5, amount: 100, description: 'Mercado Alfa', date: '2026-05-10' });
    expect(chargeAlerts([...h, hit], 2026, 5)).toEqual([
      { kind: 'spike', transactionId: hit.id, amount: 100, usual: 40, label: 'Mercado Alfa' },
    ]);
    const miss = tx({ month: 5, amount: 99.6, description: 'Mercado Alfa', date: '2026-05-10' });
    expect(chargeAlerts([...h, miss], 2026, 5)).toEqual([]);
  });

  it('needs +30 over the median for a spike, and 3 earlier charges', () => {
    const small = hist([10, 10, 10, 10]);
    expect(chargeAlerts([...small, tx({ month: 5, amount: 39, description: 'Mercado Alfa' })], 2026, 5)).toEqual([]);
    expect(chargeAlerts([...small, tx({ month: 5, amount: 40, description: 'Mercado Alfa' })], 2026, 5)).toHaveLength(1);
    const few = hist([40, 40]);
    expect(chargeAlerts([...few, tx({ month: 5, amount: 200, description: 'Mercado Alfa' })], 2026, 5).filter((x) => x.kind === 'spike')).toEqual([]);
  });

  it('flags firstLarge at 150 and not at 149.99', () => {
    const big = tx({ month: 5, amount: 150, description: 'Loja Nova' });
    expect(chargeAlerts([big], 2026, 5)).toEqual([{ kind: 'firstLarge', transactionId: big.id, amount: 150, label: 'Loja Nova' }]);
    expect(chargeAlerts([tx({ month: 5, amount: 149.99, description: 'Loja Nova' })], 2026, 5)).toEqual([]);
  });

  it('firstLarge is off when the key appeared in the previous 12 months, across years', () => {
    const old = tx({ year: 2025, month: 8, amount: 20, description: 'Loja Nova' });
    const cur = tx({ month: 5, amount: 300, description: 'Loja Nova' });
    expect(chargeAlerts([old, cur], 2026, 5)).toEqual([]);
    const tooOld = tx({ year: 2025, month: 4, amount: 20, description: 'Loja Nova' });
    expect(chargeAlerts([tooOld, cur], 2026, 5).map((x) => x.kind)).toEqual(['firstLarge']);
  });

  it('works with a single year of data', () => {
    const cur = tx({ month: 1, amount: 500, description: 'Loja Nova' });
    expect(chargeAlerts([cur], 2026, 1)).toHaveLength(1);
  });

  it('skips income, investment, deleted, refunds and empty keys', () => {
    const mk = (o: object) => tx({ month: 5, amount: 500, description: 'Loja Nova', ...o });
    expect(chargeAlerts([mk({ type: 'income' }), mk({ type: 'investment' }), mk({ deleted: true }), mk({ amount: -500 }), mk({ description: '' })], 2026, 5)).toEqual([]);
  });

  it('orders by kind then amount desc, and one transaction may carry several kinds', () => {
    const a = tx({ month: 5, amount: 300, description: 'Loja Nova', date: '2026-05-10' });
    const b = tx({ month: 5, amount: 300, description: 'Loja Nova', date: '2026-05-11' });
    const c = tx({ month: 5, amount: 200, description: 'Outra Loja' });
    expect(chargeAlerts([a, b, c], 2026, 5).map((x) => [x.kind, x.transactionId])).toEqual([
      ['double', b.id],
      ['firstLarge', a.id],
      ['firstLarge', c.id],
    ]);
  });

  it('computes the median of unsorted odd and even histories', () => {
    const run = (amounts: number[], amount: number) =>
      chargeAlerts([...hist(amounts), tx({ month: 6, amount, description: 'Mercado Alfa' })], 2026, 6).filter((x) => x.kind === 'spike');
    expect(run([10, 90, 20], 50)).toMatchObject([{ usual: 20 }]);
    expect(run([10, 90, 20], 49)).toEqual([]);
    expect(run([10, 90, 20, 30], 62.5)).toMatchObject([{ usual: 25 }]);
    expect(run([10, 90, 20, 30], 62)).toEqual([]);
  });

  it('a new merchant charged twice gets the double and one firstLarge, on the earliest', () => {
    const a = tx({ month: 5, amount: 300, description: 'Loja Nova', date: '2026-05-10' });
    const b = tx({ month: 5, amount: 300, description: 'Loja Nova', date: '2026-05-11' });
    expect(chargeAlerts([b, a], 2026, 5).map((x) => [x.kind, x.transactionId])).toEqual([
      ['double', b.id],
      ['firstLarge', a.id],
    ]);
  });

  it('chains a triple into two doubles', () => {
    const [a, b, c] = ['10', '11', '12'].map((d) => tx({ id: `tri-${d}`, month: 5, amount: 40, description: 'Cafe Sol', date: `2026-05-${d}` }));
    const r = chargeAlerts([c!, a!, b!], 2026, 5);
    expect(r.map((x) => [x.transactionId, x.otherId])).toEqual([[b!.id, a!.id], [c!.id, b!.id]]);
  });

  it('breaks same-date ties by id', () => {
    const a = tx({ id: 'a1', month: 5, amount: 40, description: 'Cafe Sol', date: '2026-05-10' });
    const b = tx({ id: 'b1', month: 5, amount: 40, description: 'Cafe Sol', date: '2026-05-10' });
    expect(chargeAlerts([b, a], 2026, 5)).toEqual([{ kind: 'double', transactionId: 'b1', otherId: 'a1', amount: 40, label: 'Cafe Sol' }]);
  });

  it('firstLarge window inner edge: seen exactly 12 months before is not new', () => {
    const old = tx({ year: 2025, month: 5, amount: 20, description: 'Loja Nova' });
    expect(chargeAlerts([old, tx({ month: 5, amount: 300, description: 'Loja Nova' })], 2026, 5)).toEqual([]);
  });

  it('firstLarge goes to the earliest qualifying charge of a new key', () => {
    const small = tx({ month: 5, amount: 20, description: 'Loja Nova', date: '2026-05-03' });
    const big = tx({ month: 5, amount: 300, description: 'Loja Nova', date: '2026-05-10' });
    expect(chargeAlerts([small, big], 2026, 5).map((x) => [x.kind, x.transactionId])).toEqual([['firstLarge', big.id]]);
  });

  it('an undated charge does not outrank a dated one for firstLarge', () => {
    const undated = tx({ id: 'a0', month: 5, amount: 300, description: 'Loja Nova' });
    const dated = tx({ id: 'z9', month: 5, amount: 300, description: 'Loja Nova', date: '2026-05-10' });
    expect(chargeAlerts([undated, dated], 2026, 5).map((x) => x.transactionId)).toEqual(['z9']);
  });
});
