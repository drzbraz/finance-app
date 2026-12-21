import type { Insight, Watch, WatchHit } from '@finance/shared';
import { mergeCards, watchCards } from '../src/analytics/detectionCards';

const watch = (over: Partial<Watch> = {}): Watch => ({
  id: 'w', name: 'Delivery', target: { kind: 'category', value: 'Delivery' }, period: 'month', condition: { kind: 'over', amount: 80 }, active: true, createdAt: 'x', ...over,
});
const hit = (over: Partial<WatchHit> = {}): WatchHit => ({ watch: watch(), spent: 92, limit: 80, transactionIds: ['a', 'b'], ...over });
/** eur.format uses a non-breaking space. */
const plain = <T extends { detail?: string }>(c: T): T => ({ ...c, detail: c.detail?.replace(/\s/g, ' ') });
const insight = (id: string, weight: number): Insight => ({ id, tone: 'info', icon: 'i', title: id, weight });

describe('watchCards', () => {
  it('words an "over" hit', () => {
    const [c] = watchCards([hit()]).map(plain);
    expect(c).toMatchObject({ id: 'watch-w', title: 'Vigia: Delivery', detail: '92,00 € de 80,00 € este mês', weight: 85, tone: 'warning', page: 'transactions' });
    expect(c.transactionId).toBeUndefined();
  });

  it('words aboveUsual and anyCharge, per period, and opens a single entry', () => {
    const [a, b] = watchCards([
      hit({ watch: watch({ period: 'year', condition: { kind: 'aboveUsual', ratio: 1.5 } }), spent: 300, limit: undefined, usual: 150, transactionIds: ['z'] }),
      hit({ watch: watch({ id: 'v', period: 'week', condition: { kind: 'anyCharge' } }), spent: 10, limit: undefined, transactionIds: ['p', 'q'] }),
    ]).map(plain);
    expect(a.detail).toBe('300,00 € acima do normal (normal 150,00 €)');
    expect(a.transactionId).toBe('z');
    expect(a.page).toBeUndefined();
    expect(b.detail).toBe('2 cobranças esta semana');
    expect(watchCards([hit({ watch: watch({ condition: { kind: 'anyCharge' } }), transactionIds: ['p'] })])[0].detail).toBe('1 cobrança este mês');
  });

  it('bypasses the detection cap but counts toward the total of 6', () => {
    const detections = [1, 2, 3, 4].map((i) => ({ ...insight(`d${i}`, 70 + i) }));
    const watches = watchCards([hit(), hit({ watch: watch({ id: 'v' }) })]);
    const cards = mergeCards([insight('p1', 10), insight('p2', 5)], detections, watches);
    expect(cards).toHaveLength(6);
    expect(cards.filter((c) => c.id.startsWith('watch-'))).toHaveLength(2);
    expect(cards.filter((c) => c.id.startsWith('d'))).toHaveLength(4);
  });

  it('keeps every watch card even when plain and detection cards would fill the total', () => {
    const watches = watchCards([hit()]);
    const cards = mergeCards([1, 2, 3, 4].map((i) => insight(`p${i}`, 99 - i)), [1, 2, 3, 4].map((i) => insight(`d${i}`, 98 - i)), watches);
    expect(cards).toHaveLength(6);
    expect(cards.some((c) => c.id === 'watch-w')).toBe(true);
  });
});
