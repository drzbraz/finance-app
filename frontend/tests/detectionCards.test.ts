import type { CategoryTrend, ChargeAlert, Insight, Subscription } from '@finance/shared';
import { alertsById, detectionCards, mergeCards, trendTitle } from '../src/analytics/detectionCards';

const sub = (over: Partial<Subscription> = {}): Subscription => ({
  key: 'netflix', label: 'Netflix', category: 'Assinaturas', monthly: 15.99, yearly: 191.88, usualDay: 15, lastSeen: '2026-10', months: 5,
  transactionIds: [], stopped: false, isNew: false, ...over,
});
const alert = (over: Partial<ChargeAlert> = {}): ChargeAlert => ({ kind: 'double', transactionId: 't1', amount: 10, label: 'Padaria', ...over });
const insight = (id: string, weight: number): Insight => ({ id, tone: 'info', icon: 'i', title: id, weight });

describe('detectionCards', () => {
  it('weights double 90, spike 80, willExceed 75, price rise/duplicate 70, new 50, rising 40', () => {
    const trends: CategoryTrend[] = [
      { category: 'Lazer', kind: 'willExceed', inMonths: 0, projected: 130, limit: 100 },
      { category: 'Delivery', kind: 'rising', months: 3, growth: 0.18, lastMonth: 139 },
    ];
    const cards = detectionCards({
      alerts: [alert({ kind: 'double', transactionId: 'a' }), alert({ kind: 'spike', transactionId: 'b', usual: 5 })],
      subscriptions: [sub({ priceRise: { from: 13.99, to: 15.99 } }), sub({ key: 'z', label: 'Z', duplicateMonth: '2026-09' })],
      trends,
    });
    // Capped at 4, highest first: the new subscription (50) and the rising category (40) are dropped.
    expect(cards.map((c) => c.weight)).toEqual([90, 80, 75, 70]);
    expect(cards[0]).toMatchObject({ transactionId: 'a', icon: '⚠️' });
  });

  it('makes one card per subscription: price rise over duplicate over new', () => {
    const all = sub({ priceRise: { from: 13.99, to: 15.99 }, duplicateMonth: '2026-09', isNew: true });
    const cards = detectionCards({ alerts: [], subscriptions: [all, sub({ key: 'x', label: 'Spotify', duplicateMonth: '2026-09', isNew: true })], trends: [] });
    expect(cards.map((c) => c.id)).toEqual(['sub-rise-netflix', 'sub-dup-x']);
    expect(cards[0].title).toContain('subiu de');
  });

  it('gives every kind its copy and target', () => {
    const cards = detectionCards({
      alerts: [alert({ kind: 'firstLarge', transactionId: 'f', label: 'Loja', amount: 200 }), alert({ kind: 'spike', transactionId: 's', label: 'Luz', amount: 90 })],
      subscriptions: [sub({ priceRise: { from: 13.99, to: 15.99 } }), sub({ key: 'x', label: 'Spotify', duplicateMonth: '2026-09' })],
      trends: [],
    });
    const byId = Object.fromEntries(cards.map((c) => [c.id, c]));
    expect(byId['charge-spike-s']).toMatchObject({ weight: 80, detail: undefined });
    expect(byId['charge-firstLarge-f']).toMatchObject({ weight: 60, transactionId: 'f' });
    expect(byId['sub-rise-netflix']).toMatchObject({ weight: 70, page: 'bills' });
    expect(byId['sub-dup-x'].title).toContain('setembro');
    const [fresh] = detectionCards({ alerts: [], subscriptions: [sub({ key: 'x', label: 'Spotify', isNew: true })], trends: [] });
    expect(fresh).toMatchObject({ id: 'sub-new-x', weight: 50, page: 'bills' });
  });

  it('a spike says what is usual', () => {
    const [c] = detectionCards({ alerts: [alert({ kind: 'spike', usual: 20 })], subscriptions: [], trends: [] });
    expect(c.detail).toMatch(/Costuma ser 20,00/);
  });

  it('words trends, this month or in n months', () => {
    expect(trendTitle({ category: 'Lazer', kind: 'willExceed', inMonths: 0 })).toBe('Lazer deve passar do limite este mês');
    expect(trendTitle({ category: 'Lazer', kind: 'willExceed', inMonths: 1 })).toBe('Lazer deve passar do limite em 1 mês');
    expect(trendTitle({ category: 'Lazer', kind: 'willExceed', inMonths: 3 })).toBe('Lazer deve passar do limite em 3 meses');
  });
});

describe('mergeCards', () => {
  it('keeps the top 4 plain insights and 4 detections, sorted by weight, at most 6', () => {
    const plain = ['p1', 'p2', 'p3', 'p4', 'p5'].map((id, i) => insight(id, 100 - i * 10));
    const detections = [95, 85, 75, 65, 55].map((w) => ({ ...insight(`d${w}`, w) }));
    const merged = mergeCards(plain, detections);
    expect(merged.map((c) => c.id)).toEqual(['p1', 'd95', 'p2', 'd85', 'p3', 'd75']);
  });

  it('works without detections', () => {
    expect(mergeCards([insight('a', 1)], []).map((c) => c.id)).toEqual(['a']);
  });
});

describe('alertsById', () => {
  it('keeps the first (highest priority) alert per transaction', () => {
    const map = alertsById([alert({ kind: 'double', transactionId: 'a' }), alert({ kind: 'firstLarge', transactionId: 'a' }), alert({ kind: 'firstLarge', transactionId: 'b' })]);
    expect(map.get('a')!.kind).toBe('double');
    expect(map.get('b')!.kind).toBe('firstLarge');
  });
});
