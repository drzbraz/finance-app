import { round2 } from '../text/money.js';
import type { Settings, Transaction } from '../types.js';

export interface ProjectionInput {
  settings: Settings;
  /** This year's and last year's entries (more years are welcome). */
  txs: Transaction[];
  today: Date;
  months: 12 | 24 | 36 | 60;
  extraMonthly?: number;
  /** Fraction per year: 0.05 is 5%. Default 0. */
  annualReturn?: number;
  /** BRL per EUR; default settings.eurBrlRate. */
  rate?: number;
}

export interface ProjectionPoint {
  month: string; // yyyy-mm
  totalEUR: number;
  brEUR: number;
  euEUR: number;
}

export interface Projection {
  start: ProjectionPoint;
  monthlyContribution: number;
  points: ProjectionPoint[];
  goalReachedAt: string | null;
}

const MONTHS_OF_HISTORY = 6;

function label(index: number): string {
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Mean of (income − expenses) over the last months before today's that have any entry. */
function averageContribution(txs: Transaction[], current: number): number {
  const net = new Map<number, number>();
  for (const t of txs) {
    if (t.deleted) continue;
    const index = t.year * 12 + t.month - 1;
    if (index >= current) continue;
    net.set(index, (net.get(index) ?? 0) + (t.type === 'income' ? t.amount : t.type === 'investment' ? 0 : -t.amount));
  }
  const recent = [...net.keys()].sort((a, b) => b - a).slice(0, MONTHS_OF_HISTORY);
  if (recent.length === 0) return 0;
  return recent.reduce((sum, k) => sum + net.get(k)!, 0) / recent.length;
}

export function projectPatrimony(input: ProjectionInput): Projection {
  const { settings, txs, today, months } = input;
  const rate = input.rate ?? settings.eurBrlRate;
  // A return of -100% or worse would give NaN: floor it just above total loss.
  const growth = (1 + Math.max(input.annualReturn ?? 0, -0.99)) ** (1 / 12) - 1;
  const current = today.getFullYear() * 12 + today.getMonth();
  const monthlyContribution = averageContribution(txs, current) + (input.extraMonthly ?? 0);

  let br = settings.patrimonyBR / rate;
  let eu = settings.patrimonyEU;
  const point = (index: number): ProjectionPoint => ({ month: label(index), totalEUR: round2(br + eu), brEUR: round2(br), euEUR: round2(eu) });
  const start = point(current);
  const points: ProjectionPoint[] = [];
  for (let i = 1; i <= months; i++) {
    br *= 1 + growth;
    eu = eu * (1 + growth) + monthlyContribution;
    points.push(point(current + i));
  }

  const goal = settings.goalBRL / rate;
  let goalReachedAt: string | null = null;
  if (settings.goalBRL > 0) {
    const hit = start.totalEUR >= round2(goal) ? start : points.find((p) => p.totalEUR >= round2(goal));
    goalReachedAt = hit ? hit.month : null;
  }
  return { start, monthlyContribution: round2(monthlyContribution), points, goalReachedAt };
}
