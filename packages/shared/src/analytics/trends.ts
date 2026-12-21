import type { Budget, Transaction } from '../types.js';
import { round2 } from '../text/money.js';
import { daysInMonth } from './bills.js';
import { budgetStatus } from './budgets.js';

export interface CategoryTrend {
  category: string;
  kind: 'rising' | 'willExceed';
  /** rising: mean month-over-month growth across the streak (0.18 = +18%/month). */
  growth?: number;
  /** rising: consecutive month-over-month increases ending at the last complete month. */
  months?: number;
  /** rising: the category's total in the last complete month. */
  lastMonth?: number;
  /** willExceed: expected spend (month-end pace, or the grown amount). */
  projected?: number;
  limit?: number;
  /** willExceed: 0 = this month, n = n months from the last complete one. */
  inMonths?: number;
}

const isFlexible = (t: Transaction) => t.type === 'variable' || t.type === 'additional';
const key = (year: number, month: number) => year * 12 + month - 1;

const MIN_MONTH = 40;
const MIN_STREAK = 3;
const MIN_GROWTH = 0.1;
const MAX_AHEAD = 6;
/** The pace needs a few days of data: from this day of the month, or once half the limit is spent. */
const PACE_FROM_DAY = 7;
const PACE_FROM_SHARE = 0.5;

interface Rising { category: string; growth: number; months: number; lastMonth: number }
interface Exceed { category: string; projected: number; limit: number; inMonths: number }

/**
 * Trends worth a heads-up. `rising`: a day-to-day category (variable + additional) whose monthly
 * total grew at least 3 months in a row, ending at the last complete month (the selected month
 * when it is before today's month, otherwise the one before it), with at least €40 in that month
 * and a mean growth of 10% or more. `willExceed` (budgeted categories): this month's spend pace
 * will pass the limit (only while viewing today's month), or a rising category will pass it
 * within 6 months at its growth rate. Pass both years' `txs` for history across January;
 * budgets are measured on the selected year only.
 */
export function trends(txs: Transaction[], budgets: Budget[], year: number, month: number, today: Date): CategoryTrend[] {
  const live = txs.filter((t) => !t.deleted);
  const target = key(year, month);
  const todayKey = key(today.getFullYear(), today.getMonth() + 1);
  const last = target < todayKey ? target : target - 1;

  const totals = new Map<string, Map<number, number>>();
  for (const t of live) {
    if (!isFlexible(t)) continue;
    const c = t.category || 'Outros';
    const byMonth = totals.get(c) ?? new Map<number, number>();
    byMonth.set(key(t.year, t.month), (byMonth.get(key(t.year, t.month)) ?? 0) + t.amount);
    totals.set(c, byMonth);
  }

  const rising: Rising[] = [];
  for (const [category, byMonth] of totals) {
    const lastTotal = round2(byMonth.get(last) ?? 0);
    if (lastTotal < MIN_MONTH) continue;
    const ratios: number[] = [];
    for (let k = last; ; k--) {
      const prev = byMonth.get(k - 1) ?? 0;
      const cur = byMonth.get(k) ?? 0;
      if (prev <= 0 || cur <= prev) break;
      ratios.push(cur / prev);
    }
    if (ratios.length < MIN_STREAK) continue;
    const growth = ratios.reduce((a, r) => a + r, 0) / ratios.length - 1;
    if (growth < MIN_GROWTH) continue;
    rising.push({ category, growth, months: ratios.length, lastMonth: lastTotal });
  }
  rising.sort((a, b) => b.growth - a.growth);

  const exceed: Exceed[] = [];
  const isCurrent = target === todayKey;
  const day = today.getDate();
  const status = budgetStatus(live.filter((t) => t.year === year), budgets, month);
  for (const s of status) {
    if (s.spent > s.limit) continue;
    if (isCurrent && (day >= PACE_FROM_DAY || s.spent >= PACE_FROM_SHARE * s.limit)) {
      const projected = (s.spent / day) * daysInMonth(year, month);
      if (projected > s.limit) {
        exceed.push({ category: s.category, projected: round2(projected), limit: s.limit, inMonths: 0 });
        continue;
      }
    }
    const r = rising.find((x) => x.category === s.category);
    if (!r || r.lastMonth > s.limit) continue;
    for (let n = 1; n <= MAX_AHEAD; n++) {
      const projected = r.lastMonth * (1 + r.growth) ** n;
      if (projected > s.limit) {
        exceed.push({ category: s.category, projected: round2(projected), limit: s.limit, inMonths: n });
        break;
      }
    }
  }
  exceed.sort((a, b) => a.inMonths - b.inMonths);

  return [
    ...exceed.map((e): CategoryTrend => ({ ...e, kind: 'willExceed' })),
    ...rising.map((r): CategoryTrend => ({ ...r, kind: 'rising' })),
  ];
}
