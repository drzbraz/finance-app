import type { Budget, RecurringItem, Settings, Transaction } from '../types.js';
import { eur, pct, round2 } from '../text/money.js';
import { totalsByType } from './aggregate.js';
import { billsForMonth, daysInMonth, isExpected } from './bills.js';
import { budgetStatus } from './budgets.js';
import { isExpense, savingsRate } from './metrics.js';

export interface MonthForecast {
  /** True only for the current month; past/future months report actuals. */
  isForecast: boolean;
  spentSoFar: number; // all expenses recorded
  projectedSpend: number;
  projectedIncome: number;
  projectedInvestment: number;
  projectedSaldo: number;
  /** Recurring amounts expected but not recorded yet, included in the projection. */
  expectedRecurring: number;
  /** Variable + additional spending expected for the days left (0 outside the current month). */
  expectedFlexibleRest: number;
  /** Typical variable spend per day used for the days left. */
  typicalDaily: number;
  /** 'history' = average of earlier months; 'pace' = this month's pace (no history yet). */
  basis: 'history' | 'pace' | 'actual';
}

/**
 * Typical variable + additional spend per day: the average of the last `history` months before
 * this one that have any such spending (months with none usually just weren't logged), per
 * calendar day. Looks across the year boundary when given last year's entries too.
 */
export function typicalDailyFlexible(txs: Transaction[], year: number, month: number, history = 3): number | null {
  const target = year * 12 + month - 1;
  const monthly = new Map<number, number>();
  for (const t of txs) {
    const k = t.year * 12 + t.month - 1;
    if (k >= target || (t.type !== 'variable' && t.type !== 'additional')) continue;
    monthly.set(k, (monthly.get(k) ?? 0) + t.amount);
  }
  const months = [...monthly.entries()].filter(([, v]) => v > 0).sort(([a], [b]) => b - a).slice(0, history);
  if (!months.length) return null;
  const perDay = months.map(([k, v]) => v / daysInMonth(Math.floor(k / 12), (k % 12) + 1));
  return perDay.reduce((a, b) => a + b, 0) / perDay.length;
}

/**
 * Month-end projection. Variable and additional spending = what is already spent + the typical
 * daily spend (last 3 months; pass last year's entries too for January) for the days left, so one big one-off (a dentist bill) is
 * not multiplied by the rest of the month. Without history it falls back to this month's pace.
 * Fixed bills, income and investments use what is recorded plus the expected amount of the
 * recurring items the month expects (active, not optional) that are not recorded yet.
 */
export function forecastMonth(
  txs: Transaction[],
  recurring: RecurringItem[],
  year: number,
  month: number,
  today: Date,
): MonthForecast {
  const inMonth = txs.filter((t) => t.year === year && t.month === month);
  const sum = (f: (t: Transaction) => boolean) => inMonth.filter(f).reduce((a, t) => a + t.amount, 0);
  const spentSoFar = round2(sum(isExpense));
  const income = sum((t) => t.type === 'income');
  const investment = sum((t) => t.type === 'investment');
  const isCurrent = today.getFullYear() === year && today.getMonth() + 1 === month;
  if (!isCurrent) {
    return {
      isForecast: false,
      spentSoFar,
      projectedSpend: spentSoFar,
      projectedIncome: round2(income),
      projectedInvestment: round2(investment),
      projectedSaldo: round2(income - spentSoFar - investment),
      expectedRecurring: 0,
      expectedFlexibleRest: 0,
      typicalDaily: 0,
      basis: 'actual',
    };
  }

  const elapsed = today.getDate();
  const dim = daysInMonth(year, month);
  const daysLeft = dim - elapsed;
  const flexible = sum((t) => t.type === 'variable' || t.type === 'additional');
  const fixed = sum((t) => t.type === 'fixed');
  const missing = recurring.filter(
    (r) => isExpected(r) && !inMonth.some((t) => t.type === r.type && t.description === r.description),
  );
  const expected = (type: string) => missing.filter((r) => r.type === type).reduce((a, r) => a + (r.expectedAmount ?? 0), 0);

  const history = typicalDailyFlexible(txs, year, month);
  const typicalDaily = history ?? flexible / elapsed;
  const expectedFlexibleRest = typicalDaily * daysLeft;

  const projectedSpend = round2(fixed + expected('fixed') + flexible + expectedFlexibleRest);
  const projectedIncome = round2(income + expected('income'));
  const projectedInvestment = round2(investment + expected('investment'));
  return {
    isForecast: true,
    spentSoFar,
    projectedSpend,
    projectedIncome,
    projectedInvestment,
    projectedSaldo: round2(projectedIncome - projectedSpend - projectedInvestment),
    expectedRecurring: round2(expected('fixed') + expected('income') + expected('investment')),
    expectedFlexibleRest: round2(expectedFlexibleRest),
    typicalDaily: round2(typicalDaily),
    basis: history === null ? 'pace' : 'history',
  };
}

export type InsightTone = 'good' | 'info' | 'warning' | 'bad';

export interface Insight {
  id: string;
  tone: InsightTone;
  icon: string;
  title: string;
  detail?: string;
  /** Higher = shown first. */
  weight: number;
}

export interface InsightInput {
  txs: Transaction[];
  budgets: Budget[];
  recurring: RecurringItem[];
  settings: Settings;
  year: number;
  month: number;
  today: Date;
  /** Last year's entries: only the forecast's typical daily spend looks at them (January to March). */
  prevYearTxs?: Transaction[];
}

/** Plain-language cards for the home page, most important first. */
export function insights({ txs, budgets, recurring, settings, year, month, today, prevYearTxs = [] }: InsightInput): Insight[] {
  const out: Insight[] = [];
  const forecast = forecastMonth([...prevYearTxs, ...txs], recurring, year, month, today);

  if (forecast.isForecast) {
    const negative = forecast.projectedSaldo < 0;
    out.push({
      id: 'forecast',
      tone: negative ? 'warning' : 'good',
      icon: negative ? '📉' : '📈',
      title: negative
        ? `No ritmo atual, o mês fecha em ${eur.format(forecast.projectedSaldo)}`
        : `No ritmo atual, sobram ${eur.format(forecast.projectedSaldo)} no fim do mês`,
      detail:
        `Gastos previstos: ${eur.format(forecast.projectedSpend)} (até agora ${eur.format(forecast.spentSoFar)}` +
        (forecast.expectedFlexibleRest > 0
          ? ` + ~${eur.format(forecast.expectedFlexibleRest)} de variáveis nos próximos dias, ${forecast.basis === 'history' ? 'pela sua média' : 'no ritmo do mês'}).`
          : ').'),
      weight: negative ? 90 : 40,
    });
  }

  const overdue = billsForMonth(txs, recurring, year, month, today).filter((b) => b.bucket === 'overdue');
  if (overdue.length) {
    out.push({
      id: 'overdue',
      tone: 'bad',
      icon: '⏰',
      title: overdue.length === 1 ? `${overdue[0].item.description} está atrasada` : `${overdue.length} contas atrasadas`,
      detail: overdue.slice(0, 3).map((b) => `${b.item.description} ${eur.format(b.amount)}`).join(' · '),
      weight: 100,
    });
  }

  for (const b of budgetStatus(txs, budgets, month)) {
    if (b.state === 'ok') continue;
    out.push({
      id: `budget-${b.category}`,
      tone: b.state === 'over' ? 'bad' : 'warning',
      icon: b.state === 'over' ? '🚨' : '⚠️',
      title:
        b.state === 'over'
          ? `${b.category} passou do orçamento em ${eur.format(-b.remaining)}`
          : `${b.category} já usou ${pct.format(b.pct)} do orçamento`,
      detail: `${eur.format(b.spent)} de ${eur.format(b.limit)}`,
      weight: b.state === 'over' ? 80 : 60,
    });
  }

  const rate = savingsRate(totalsByType(txs))[month - 1];
  if (rate !== null && rate !== undefined) {
    const hit = rate >= settings.savingsRateTarget;
    out.push({
      id: 'savings',
      tone: hit ? 'good' : 'info',
      icon: hit ? '🎯' : '💡',
      title: hit
        ? `Você investiu ${pct.format(rate)} da receita, acima da meta de ${pct.format(settings.savingsRateTarget)}`
        : `Taxa de poupança em ${pct.format(rate)}; a meta é ${pct.format(settings.savingsRateTarget)}`,
      weight: hit ? 30 : 45,
    });
  }

  const biggest = txs.filter((t) => isExpense(t) && t.month === month).sort((a, b) => b.amount - a.amount)[0];
  if (biggest) {
    out.push({
      id: 'biggest',
      tone: 'info',
      icon: '🧾',
      title: `Maior gasto do mês: ${biggest.description}`,
      detail: `${eur.format(biggest.amount)} · ${biggest.category}`,
      weight: 10,
    });
  }

  return out.sort((a, b) => b.weight - a.weight);
}
