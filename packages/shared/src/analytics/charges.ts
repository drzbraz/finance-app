import type { Transaction } from '../types.js';
import { descriptionKey, hasRealDate } from '../text/key.js';

export type ChargeAlertKind = 'double' | 'spike' | 'firstLarge';

export interface ChargeAlert {
  kind: ChargeAlertKind;
  transactionId: string;
  /** The other charge of a `double` pair. */
  otherId?: string;
  amount: number;
  /** The usual amount (median of earlier charges) for a `spike`. */
  usual?: number;
  label: string;
}

export const CHARGE_THRESHOLDS = {
  doubleDays: 3,
  spikeRatio: 2.5,
  spikeMinDelta: 30,
  firstLargeMin: 150,
  firstLargeLookbackMonths: 12,
  spikeMinHistory: 3,
};

const monthKey = (year: number, month: number) => year * 12 + month - 1;
const KIND_ORDER: Record<ChargeAlertKind, number> = { double: 0, spike: 1, firstLarge: 2 };

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;

/** By date (undated after dated), then id. */
function chronological(a: Transaction, b: Transaction): number {
  const da = a.date ?? '\uffff';
  const db = b.date ?? '\uffff';
  if (da !== db) return da < db ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Unusual individual charges of the selected month: the same charge twice within a few days
 * (`double`), a charge far above what that merchant usually costs (`spike`), and a big charge
 * from a merchant not seen in the last year (`firstLarge`). Pass every loaded year's entries.
 */
export function chargeAlerts(txs: Transaction[], year: number, month: number): ChargeAlert[] {
  const T = CHARGE_THRESHOLDS;
  const selected = monthKey(year, month);
  const byKey = new Map<string, Transaction[]>();
  for (const t of txs) {
    if (t.deleted || t.amount <= 0 || !(t.type === 'fixed' || t.type === 'variable' || t.type === 'additional')) continue;
    const k = descriptionKey(t.description);
    if (!k) continue;
    (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(t);
  }

  const out: ChargeAlert[] = [];
  for (const list of byKey.values()) {
    const inMonth = list.filter((t) => monthKey(t.year, t.month) === selected);
    if (!inMonth.length) continue;

    // double: a real-dated pair of equal amounts <= 3 days apart, reported on the later charge.
    const dated = list.filter(hasRealDate).sort(chronological);
    for (const later of dated) {
      if (monthKey(later.year, later.month) !== selected) continue;
      const partner = dated.filter(
        (o) => o !== later && chronological(o, later) < 0 && Math.abs(o.amount - later.amount) <= 0.01 && dayNumber(later.date!) - dayNumber(o.date!) <= T.doubleDays,
      ).pop();
      if (partner) out.push({ kind: 'double', transactionId: later.id, otherId: partner.id, amount: later.amount, label: later.description });
    }

    const earlier = list.filter((t) => monthKey(t.year, t.month) < selected);
    const usual = earlier.length >= T.spikeMinHistory ? median(earlier.map((t) => t.amount)) : null;
    const seenLately = earlier.some((t) => monthKey(t.year, t.month) >= selected - T.firstLargeLookbackMonths);
    const earliest = inMonth.filter((t) => t.amount >= T.firstLargeMin).sort(chronological)[0];
    for (const t of inMonth) {
      if (usual !== null && t.amount >= usual * T.spikeRatio - 1e-9 && t.amount >= usual + T.spikeMinDelta - 1e-9) {
        out.push({ kind: 'spike', transactionId: t.id, amount: t.amount, usual, label: t.description });
      }
      if (!seenLately && t === earliest && t.amount >= T.firstLargeMin) {
        out.push({ kind: 'firstLarge', transactionId: t.id, amount: t.amount, label: t.description });
      }
    }
  }
  return out.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.amount - a.amount || (a.transactionId < b.transactionId ? -1 : 1));
}
