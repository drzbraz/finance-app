import { mergeRecurring, monthReport, type MonthReport } from '@finance/shared';
import { MONTH, YEAR, strictObject, yearWithPrevious } from './data.js';
import { EUR_NOTE, FRACTION_NOTE } from '../glossary.js';
import type { ToolDef, ToolDeps } from '../tool.js';

export function monthReportTool(deps: ToolDeps): ToolDef<{ year: number; month: number }, MonthReport> {
  return {
    name: 'month_report',
    kind: 'read',
    description: `The month in one page (Relatório): totals, savings rate, biggest changes against the usual month, bills, receivables, subscriptions, goals and what to expect next month. ${EUR_NOTE} ${FRACTION_NOTE} goals can be in BRL (see their currency).`,
    inputSchema: strictObject({ year: YEAR, month: MONTH }),
    async run({ year, month }, { today }) {
      const [{ txs, lastYear }, stored, goals, settings] = await Promise.all([
        yearWithPrevious(deps, year),
        deps.recurring.list(),
        deps.goals.list(),
        deps.settings.get(),
      ]);
      return monthReport({ txs: [...lastYear, ...txs], recurring: mergeRecurring(txs, stored, month), goals, settings, year, month, today });
    },
  };
}
