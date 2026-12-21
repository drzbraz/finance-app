import type { CategoryTrend, ChargeAlert, ChargeAlertKind, Insight, Subscription, WatchHit } from '@finance/shared';
import { eur, MONTH_NAMES } from '../util';

/** An Início card for something the detections found; `transactionId` opens that entry, `page` navigates. */
export type DetectionCard = Insight & { transactionId?: string; page?: 'bills' | 'transactions' };

/** Início shows at most this many detection cards, highest weight first. */
export const MAX_DETECTION_CARDS = 4;

export const WEIGHTS = { watch: 85, double: 90, spike: 80, willExceed: 75, subscription: 70, firstLarge: 60, newSubscription: 50, rising: 40 } as const;

/** Names the kind of a charge alert (the ⚠ marker in Transações). */
/** One alert per transaction: the first one wins, and `chargeAlerts` orders double before spike before firstLarge. */
export function alertsById(alerts: ChargeAlert[]): Map<string, ChargeAlert> {
  const out = new Map<string, ChargeAlert>();
  for (const a of alerts) if (!out.has(a.transactionId)) out.set(a.transactionId, a);
  return out;
}

export const ALERT_LABEL: Record<ChargeAlertKind, string> = {
  double: 'Cobrança em dobro',
  spike: 'Valor bem acima do normal',
  firstLarge: 'Primeira cobrança grande deste lugar',
};

export function trendTitle(t: CategoryTrend): string {
  if (t.kind === 'rising') return `${t.category} sobe há ${t.months} meses (+${Math.round((t.growth ?? 0) * 100)}%/mês)`;
  const when = t.inMonths === 0 ? 'este mês' : t.inMonths === 1 ? 'em 1 mês' : `em ${t.inMonths} meses`;
  return `${t.category} deve passar do limite ${when}`;
}

export function trendDetail(t: CategoryTrend): string {
  if (t.kind === 'rising') return `Último mês completo: ${eur.format(t.lastMonth ?? 0)}`;
  return `Previsto ${eur.format(t.projected ?? 0)} para um limite de ${eur.format(t.limit ?? 0)}`;
}

/** "2026-09" → "setembro". */
export const monthName = (yyyymm: string) => MONTH_NAMES[Number(yyyymm.slice(5, 7)) - 1]!.toLowerCase();

function alertCard(a: ChargeAlert): DetectionCard {
  const base = { id: `charge-${a.kind}-${a.transactionId}`, tone: 'warning' as const, icon: '⚠️', transactionId: a.transactionId };
  if (a.kind === 'double') return { ...base, title: `${a.label}: cobrado 2 vezes`, detail: `${eur.format(a.amount)} duas vezes em poucos dias`, weight: WEIGHTS.double };
  if (a.kind === 'spike') {
    return { ...base, title: `${a.label}: ${eur.format(a.amount)}, bem acima do normal`, detail: a.usual === undefined ? undefined : `Costuma ser ${eur.format(a.usual)}`, weight: WEIGHTS.spike };
  }
  return { ...base, tone: 'info', title: `${a.label}: primeira cobrança grande`, detail: `${eur.format(a.amount)} num lugar que você não usava há mais de um ano`, weight: WEIGHTS.firstLarge };
}

/** One card per subscription: price rise, else a duplicate charge, else new. */
function subscriptionCard(s: Subscription): DetectionCard | null {
  const also = [s.duplicateMonth && `cobrada 2 vezes em ${monthName(s.duplicateMonth)}`, s.isNew && 'assinatura nova'].filter(Boolean).join(' · ');
  if (s.priceRise) {
    return { id: `sub-rise-${s.key}`, tone: 'warning', icon: '📈', page: 'bills', weight: WEIGHTS.subscription, title: `${s.label} subiu de ${eur.format(s.priceRise.from)} para ${eur.format(s.priceRise.to)}`, detail: also ? `O preço da assinatura subiu · ${also}` : 'O preço da assinatura subiu' };
  }
  if (s.duplicateMonth) {
    return { id: `sub-dup-${s.key}`, tone: 'warning', icon: '🔁', page: 'bills', weight: WEIGHTS.subscription, title: `${s.label} cobrada 2 vezes em ${monthName(s.duplicateMonth)}`, detail: s.isNew ? 'Assinatura nova · confira se não é duplicada' : 'Confira se não é uma assinatura duplicada' };
  }
  if (s.isNew) {
    return { id: `sub-new-${s.key}`, tone: 'info', icon: '🆕', page: 'bills', weight: WEIGHTS.newSubscription, title: `Nova assinatura: ${s.label}`, detail: `${eur.format(s.monthly)} por mês, ${eur.format(s.yearly)} por ano` };
  }
  return null;
}

/** The detection cards, highest weight first, capped for Início. */
export function detectionCards(input: { alerts: ChargeAlert[]; subscriptions: Subscription[]; trends: CategoryTrend[] }): DetectionCard[] {
  const cards: DetectionCard[] = [
    ...input.alerts.map(alertCard),
    ...input.subscriptions.map(subscriptionCard).filter((c): c is DetectionCard => c !== null),
    ...input.trends.map((t): DetectionCard => ({
      id: `trend-${t.kind}-${t.category}`,
      tone: t.kind === 'willExceed' ? 'bad' : 'warning',
      icon: t.kind === 'willExceed' ? '🎯' : '📊',
      title: trendTitle(t),
      detail: trendDetail(t),
      weight: t.kind === 'willExceed' ? WEIGHTS.willExceed : WEIGHTS.rising,
    })),
  ];
  return cards.sort((a, b) => b.weight - a.weight).slice(0, MAX_DETECTION_CARDS);
}

const PERIOD_LABEL = { week: 'esta semana', month: 'este mês', year: 'este ano' } as const;

/** One Início card per triggered watch; a single entry opens itself, otherwise Transações. */
export function watchCards(hits: WatchHit[]): DetectionCard[] {
  return hits.map((h): DetectionCard => {
    const { watch } = h;
    const when = PERIOD_LABEL[watch.period];
    const n = h.transactionIds.length;
    const detail =
      watch.condition.kind === 'over' ? `${eur.format(h.spent)} de ${eur.format(h.limit ?? watch.condition.amount)} ${when}`
      : watch.condition.kind === 'aboveUsual' ? `${eur.format(h.spent)} acima do normal (normal ${eur.format(h.usual ?? 0)})`
      : `${n} ${n === 1 ? 'cobrança' : 'cobranças'} ${when}`;
    const base = { id: `watch-${watch.id}`, tone: 'warning' as const, icon: '👁️', weight: WEIGHTS.watch, title: `Vigia: ${watch.name}`, detail };
    return n === 1 ? { ...base, transactionId: h.transactionIds[0] } : { ...base, page: 'transactions' };
  });
}

/**
 * The plain insights (their own top 4) and the detection cards (top 4), together by weight, at most 6.
 * Watch cards are the user's own rules: no detection cap, and they keep their place in the total.
 */
export function mergeCards(plain: Insight[], detections: DetectionCard[], watches: DetectionCard[] = []): DetectionCard[] {
  const kept = watches.slice(0, 6);
  const others = [...plain.slice(0, 4), ...detections.slice(0, MAX_DETECTION_CARDS)].sort((a, b) => b.weight - a.weight).slice(0, 6 - kept.length);
  return [...others, ...kept].sort((a, b) => b.weight - a.weight);
}
