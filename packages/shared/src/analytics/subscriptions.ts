import type { RecurringItem, Transaction } from '../types.js';
import { round2 } from '../text/money.js';
import { descriptionKey, hasRealDate } from '../text/key.js';

export interface Subscription {
  key: string;
  label: string;
  category: string;
  monthly: number;
  yearly: number;
  /** Median day of the month of the real-dated charges; null when none has a real date. */
  usualDay: number | null;
  /** yyyy-mm of the latest charge. */
  lastSeen: string;
  /** In how many of the 6 complete months before today's month it was charged. */
  months: number;
  /** This year's entries of the group. */
  transactionIds: string[];
  priceRise?: { from: number; to: number };
  /** Most recent yyyy-mm (in the window) with 2 or more charges. */
  duplicateMonth?: string;
  stopped: boolean;
  isNew: boolean;
}

const isFlexible = (t: Transaction) => t.type === 'variable' || t.type === 'additional';
const key = (year: number, month: number) => year * 12 + month - 1;
const label = (k: number) => `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Chronological: by month, then real date, then id. */
function byTime(a: Transaction, b: Transaction): number {
  const k = key(a.year, a.month) - key(b.year, b.month);
  if (k) return k;
  const da = hasRealDate(a) ? a.date! : '';
  const db = hasRealDate(b) ? b.date! : '';
  if (da !== db) return da < db ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

interface Group {
  key: string;
  charges: Transaction[]; // chronological, within the window
  months: number;
  duplicateMonth?: number;
}

/** Groups that qualify as subscriptions when "today" is `today`. */
function qualify(txs: Transaction[], blocked: Set<string>, today: Date): Group[] {
  const current = key(today.getFullYear(), today.getMonth() + 1);
  const first = current - 6;
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) {
    const k = key(t.year, t.month);
    if (t.deleted || !isFlexible(t) || t.amount <= 0 || k < first || k > current) continue;
    const dk = descriptionKey(t.description);
    if (!dk || blocked.has(dk)) continue;
    (groups.get(dk) ?? groups.set(dk, []).get(dk)!).push(t);
  }

  const out: Group[] = [];
  for (const [dk, list] of groups) {
    const charges = list.sort(byTime);
    const months = new Set(charges.map((t) => key(t.year, t.month)).filter((k) => k < current)).size;
    if (months < 3) continue;
    const earlier = charges.slice(0, -1).map((t) => t.amount);
    const mid = median(earlier);
    if (!earlier.every((a) => Math.abs(a - mid) <= mid * 0.15)) continue;

    const perMonth = new Map<number, number>();
    for (const t of charges) perMonth.set(key(t.year, t.month), (perMonth.get(key(t.year, t.month)) ?? 0) + 1);
    // A double month only stands out when most months have a single charge; a steady twice-a-month charge is not a duplicate.
    const single = [...perMonth.values()].filter((n) => n === 1).length;
    const dupes = single * 2 > perMonth.size ? [...perMonth].filter(([, n]) => n >= 2).map(([k]) => k) : [];
    out.push({ key: dk, charges, months, duplicateMonth: dupes.length ? Math.max(...dupes) : undefined });
  }
  return out;
}

/**
 * "Assinaturas": day-to-day charges (variable + additional) that come back month after month,
 * the way a forgotten subscription does. Needs the 6 complete months before today's month
 * (pass both years' entries) plus the current one. Qualifies when seen in at least 3 of those 6
 * months with amounts within 15% of each other; the latest charge is left out of that check so
 * one price rise stays one subscription. Merchants already registered as a bill are skipped.
 */
export function findSubscriptions(
  txs: Transaction[],
  recurring: RecurringItem[],
  today: Date,
): { items: Subscription[]; yearlyTotal: number } {
  const blocked = new Set(recurring.filter((r) => !r.removed).map((r) => descriptionKey(r.description)).filter(Boolean));
  const current = key(today.getFullYear(), today.getMonth() + 1);
  const endOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0);
  const before = new Set(qualify(txs, blocked, endOfLastMonth).map((g) => g.key));

  const items: Subscription[] = qualify(txs, blocked, today).map((g) => {
    const latest = g.charges[g.charges.length - 1]!;
    const latestMonth = key(latest.year, latest.month);
    const previous = g.charges.filter((t) => key(t.year, t.month) < latestMonth).pop();
    const days = g.charges.filter(hasRealDate).map((t) => Number(t.date!.slice(8, 10)));
    const usualDay = days.length ? Math.floor(median(days)) : null;
    const seenNow = g.charges.some((t) => key(t.year, t.month) === current);
    const risen = !!previous && latest.amount - previous.amount >= Math.max(1, previous.amount * 0.05) - 1e-9;
    const sub: Subscription = {
      key: g.key,
      label: latest.description,
      category: latest.category,
      monthly: latest.amount,
      yearly: round2(latest.amount * 12),
      usualDay,
      lastSeen: label(key(latest.year, latest.month)),
      months: g.months,
      transactionIds: txs
        .filter((t) => !t.deleted && t.amount > 0 && t.year === today.getFullYear() && key(t.year, t.month) <= current && isFlexible(t) && descriptionKey(t.description) === g.key)
        .map((t) => t.id),
      stopped: !seenNow && usualDay !== null && today.getDate() > usualDay + 7,
      isNew: !before.has(g.key),
    };
    if (risen && previous) sub.priceRise = { from: previous.amount, to: latest.amount };
    if (g.duplicateMonth !== undefined) sub.duplicateMonth = label(g.duplicateMonth);
    return sub;
  });

  items.sort((a, b) => b.yearly - a.yearly);
  return { items, yearlyTotal: round2(items.reduce((sum, s) => sum + s.yearly, 0)) };
}
