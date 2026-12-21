import type { Goal, RecurringItem, Settings, Transaction } from '../types.js';
import { round2 } from '../text/money.js';
import { totalsByType } from './aggregate.js';
import { billsForMonth, daysInMonth, isExpected } from './bills.js';
import { goalStatus, type GoalStatus } from './goals.js';
import { typicalDailyFlexible } from './insights.js';
import { receivableTotal } from './receivables.js';
import { findSubscriptions } from './subscriptions.js';
import { flexibleHistory } from './unusual.js';

export interface MonthReport {
  year: number;
  month: number;
  income: number;
  expenses: number;
  investments: number;
  saldo: number;
  /** Investments ÷ income; null without income. */
  savingsRate: number | null;
  savingsTarget: number;
  /** Day-to-day categories furthest from their usual month (top 3 by |delta|). */
  biggestChanges: { category: string; spent: number; usual: number; delta: number }[];
  bills: { paid: number; missed: string[] };
  receivablesOutstanding: number;
  subscriptionsYearly: number;
  goals: GoalStatus[];
  nextMonth: { expectedSpend: number; expectedIncome: number; expectedSaldo: number };
}

export interface MonthReportInput {
  /** The report year's entries, plus the previous year's for the history of a January report. */
  txs: Transaction[];
  recurring: RecurringItem[];
  goals: Goal[];
  settings: Settings;
  year: number;
  month: number;
  today: Date;
}

/** The monthly summary: where the month landed, what changed, bills, goals and what to expect next. */
export function monthReport({ txs, recurring, goals, settings, year, month, today }: MonthReportInput): MonthReport {
  const yearTxs = txs.filter((t) => t.year === year);
  const totals = totalsByType(yearTxs);
  const i = month - 1;
  const income = totals.income[i];
  const investments = totals.investment[i];
  const expenses = totals.fixed[i] + totals.variable[i] + totals.additional[i];

  const history = flexibleHistory(txs, year, month);
  const biggestChanges = history
    ? [...new Set([...history.spentBy.keys(), ...history.pastBy.keys()])]
        .map((category) => {
          const spent = round2(history.spentBy.get(category) ?? 0);
          const usual = round2((history.pastBy.get(category) ?? 0) / history.months);
          return { category, spent, usual, delta: round2(spent - usual) };
        })
        .filter((c) => c.spent !== 0 || c.usual !== 0)
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
        .slice(0, 3)
    : [];

  const bills = billsForMonth(yearTxs, recurring, year, month, today);
  const lastDay = new Date(year, month, 0);
  const planned = recurring.filter((r) => isExpected(r) && !r.removed);
  const expectedOf = (type: RecurringItem['type']) => planned.filter((r) => r.type === type).reduce((a, r) => a + (r.expectedAmount ?? 0), 0);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const flexible = (typicalDailyFlexible(txs, nextYear, nextMonth) ?? 0) * daysInMonth(nextYear, nextMonth);
  const expectedIncome = round2(expectedOf('income'));
  const expectedSpend = round2(expectedOf('fixed') + flexible);

  return {
    year,
    month,
    income: round2(income),
    expenses: round2(expenses),
    investments: round2(investments),
    saldo: round2(income - expenses - investments),
    savingsRate: income > 0 ? investments / income : null,
    savingsTarget: settings.savingsRateTarget,
    biggestChanges,
    bills: { paid: bills.filter((b) => b.bucket === 'done').length, missed: bills.filter((b) => b.bucket === 'overdue').map((b) => b.item.description) },
    receivablesOutstanding: receivableTotal(yearTxs, month),
    subscriptionsYearly: findSubscriptions(txs, recurring, lastDay).yearlyTotal,
    goals: goals.map((g) => goalStatus(g, settings, totals, today)),
    nextMonth: { expectedSpend, expectedIncome, expectedSaldo: round2(expectedIncome - expectedSpend - expectedOf('investment')) },
  };
}
