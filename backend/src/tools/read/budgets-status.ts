import { budgetStatus, type BudgetStatus } from '@finance/shared';
import { MONTH, YEAR, strictObject } from './data.js';
import { FRACTION_NOTE } from '../glossary.js';
import type { ToolDef, ToolDeps } from '../tool.js';

export function budgetsStatusTool(deps: ToolDeps): ToolDef<{ year: number; month: number }, BudgetStatus[]> {
  return {
    name: 'budgets_status',
    kind: 'read',
    description: `Spending against each category budget in a month: spent and limit (EUR), pct (spent / limit as a fraction, 0.8 = 80%, over 1 = over budget), remaining and state (ok, warning, over). ${FRACTION_NOTE}`,
    inputSchema: strictObject({ year: YEAR, month: MONTH }),
    async run({ year, month }) {
      const [txs, budgets] = await Promise.all([deps.transactions.listLive(year), deps.budgets.list()]);
      return budgetStatus(txs, budgets, month);
    },
  };
}
