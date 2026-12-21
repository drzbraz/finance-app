import type { Transaction, Watch } from '../types.js';
import { descriptionKey, hasRealDate } from '../text/key.js';
import { normalize } from '../text/normalize.js';
import { round2 } from '../text/money.js';

export interface WatchHit {
  watch: Watch;
  /** Spent on matching entries in the current period. */
  spent: number;
  /** The `over` condition's amount. */
  limit?: number;
  /** The mean of the previous (up to 3) periods covered by the data, for `aboveUsual`. */
  usual?: number;
  /** The matching entries of the current period. */
  transactionIds: string[];
}

const EXPENSES = new Set(['fixed', 'variable', 'additional']);
const USUAL_PERIODS = 3;
const DAY_MS = 86_400_000;

/** Index of the period an entry falls in (consecutive integers), or null when it has no usable date. */
type Locate = (t: Transaction) => number | null;

/** Days since the epoch of a yyyy-mm-dd date, offset so that weeks start on Monday. */
const mondayWeek = (year: number, month: number, day: number) => Math.floor((Date.UTC(year, month - 1, day) / DAY_MS + 3) / 7);

const LOCATE: Record<Watch['period'], Locate> = {
  week: (t) => {
    if (!hasRealDate(t)) return null;
    const [y, m, d] = t.date!.split('-').map(Number);
    return mondayWeek(y!, m!, d!);
  },
  month: (t) => t.year * 12 + t.month - 1,
  year: (t) => t.year,
};

function currentIndex(period: Watch['period'], today: Date): number {
  if (period === 'week') return mondayWeek(today.getFullYear(), today.getMonth() + 1, today.getDate());
  if (period === 'month') return today.getFullYear() * 12 + today.getMonth();
  return today.getFullYear();
}

function matches(target: Watch['target']): (t: Transaction) => boolean {
  if (target.kind === 'category') return (t) => (t.category || 'Outros') === target.value;
  if (target.kind === 'tag') {
    const wanted = normalize(target.value);
    return (t) => t.tags.some((tag) => normalize(tag) === wanted);
  }
  const wanted = descriptionKey(target.value);
  return (t) => wanted !== '' && descriptionKey(t.description).includes(wanted);
}

/**
 * Which active watches are triggered by the entries of the period (week Monday-Sunday, month or year)
 * that contains `today`. Only live expenses count. Entries without a real date (none, or from a spreadsheet) never belong to a week.
 * `aboveUsual` averages the previous periods (up to 3) that the given entries cover, so a short history is not diluted by zeros.
 */
export function evaluateWatches(watches: Watch[], txs: Transaction[], today: Date): WatchHit[] {
  const expenses = txs.filter((t) => EXPENSES.has(t.type) && t.amount > 0 && !t.deleted);
  const hits: WatchHit[] = [];
  for (const watch of watches) {
    if (!watch.active) continue;
    const locate = LOCATE[watch.period];
    let earliest = Infinity;
    for (const t of expenses) earliest = Math.min(earliest, locate(t) ?? Infinity);
    const current = currentIndex(watch.period, today);
    const matching = expenses.filter(matches(watch.target));
    const entriesAt = (index: number) => matching.filter((t) => locate(t) === index);
    const inPeriod = entriesAt(current);
    const spent = round2(inPeriod.reduce((total, t) => total + t.amount, 0));
    const transactionIds = inPeriod.map((t) => t.id);
    const { condition } = watch;
    if (condition.kind === 'anyCharge') {
      if (inPeriod.length > 0) hits.push({ watch, spent, transactionIds });
    } else if (condition.kind === 'over') {
      if (spent > condition.amount) hits.push({ watch, spent, limit: condition.amount, transactionIds });
    } else {
      const covered = Math.min(USUAL_PERIODS, current - earliest);
      let previous = 0;
      for (let back = 1; back <= covered; back++) previous += entriesAt(current - back).reduce((total, t) => total + t.amount, 0);
      const usual = covered > 0 ? previous / covered : 0;
      if (usual > 0 && spent > usual * condition.ratio) hits.push({ watch, spent, usual: round2(usual), transactionIds });
    }
  }
  return hits;
}
