import type { Transaction } from '../types.js';
import { round2 } from '../text/money.js';
import { totalsByType } from './aggregate.js';
import { billsForMonth, isExpected } from './bills.js';
import { budgetStatus } from './budgets.js';
import { chargeAlerts } from './charges.js';
import { forecastMonth, typicalDailyFlexible, type InsightInput } from './insights.js';
import { findSubscriptions } from './subscriptions.js';

export type HealthReason =
  | { code: 'negativeForecast'; saldo: number }
  | { code: 'overdueBills'; count: number }
  | { code: 'budgetOver'; category: string; pct: number }
  | { code: 'chargeAlert'; count: number }
  | { code: 'budgetNear'; category: string; pct: number }
  | { code: 'savingsBelowTarget'; rate: number; target: number }
  | { code: 'priceRise'; count: number }
  | { code: 'aheadOfUsual'; amount: number }
  | { code: 'billsOnTrack' };

export interface MonthHealth {
  level: 'good' | 'attention' | 'bad';
  reasons: HealthReason[];
}

/** A budget this far over its limit (ratio spent / limit) is bad, not just attention. */
export const BUDGET_BAD = 1.2;

/**
 * "Am I doing okay?" for one month. `txs` is the viewed year; `prevYearTxs` is history for the
 * detections and the typical month. Bad: the month closes negative, a bill is overdue or a budget
 * is over 120%. Attention: a suspicious charge, a budget at 80% or more, savings under the target
 * or a subscription price rise (today's month only). Otherwise good. Bad and attention levels list
 * only their problems (worst first); good lists the positives (possibly none).
 */
export function monthHealth(input: InsightInput & { prevYearTxs?: Transaction[] }): MonthHealth {
  const { txs, budgets, recurring, settings, year, month, today, prevYearTxs = [] } = input;
  const history = [...prevYearTxs, ...txs];
  const forecast = forecastMonth(history, recurring, year, month, today);
  const isCurrent = forecast.isForecast;
  const bad: HealthReason[] = [];
  const attention: HealthReason[] = [];

  if (forecast.projectedSaldo < 0) bad.push({ code: 'negativeForecast', saldo: forecast.projectedSaldo });

  const bills = billsForMonth(txs, recurring, year, month, today);
  const overdue = bills.filter((b) => b.bucket === 'overdue').length;
  if (overdue) bad.push({ code: 'overdueBills', count: overdue });

  for (const b of budgetStatus(txs, budgets, month)) {
    if (b.pct > BUDGET_BAD) bad.push({ code: 'budgetOver', category: b.category, pct: b.pct });
    else if (b.state !== 'ok') attention.push({ code: 'budgetNear', category: b.category, pct: b.pct });
  }

  const alerts = chargeAlerts(history, year, month).length;
  if (alerts) attention.push({ code: 'chargeAlert', count: alerts });

  const t = totalsByType(txs);
  const income = isCurrent ? forecast.projectedIncome : t.income[month - 1]!;
  const invested = isCurrent ? forecast.projectedInvestment : t.investment[month - 1]!;
  if (income > 0) {
    const rate = invested / income;
    if (rate < settings.savingsRateTarget) attention.push({ code: 'savingsBelowTarget', rate, target: settings.savingsRateTarget });
  }

  if (isCurrent) {
    const rises = findSubscriptions(history, recurring, today).items.filter((s) => s.priceRise).length;
    if (rises) attention.push({ code: 'priceRise', count: rises });
  }

  if (bad.length) return { level: 'bad', reasons: [...bad, ...attention] };
  if (attention.length) return { level: 'attention', reasons: attention };

  const good: HealthReason[] = [];
  if (isCurrent) {
    const typical = typicalDailyFlexible(history, year, month);
    if (typical !== null) {
      const spent = txs.filter((x) => x.month === month && (x.type === 'variable' || x.type === 'additional')).reduce((a, x) => a + x.amount, 0);
      const ahead = round2(typical * today.getDate() - spent);
      if (ahead > 0) good.push({ code: 'aheadOfUsual', amount: ahead });
    }
  }
  if (recurring.some(isExpected) && !overdue) good.push({ code: 'billsOnTrack' });
  return { level: 'good', reasons: good };
}
