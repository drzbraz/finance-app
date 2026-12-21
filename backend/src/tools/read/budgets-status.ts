import { budgetStatus, type BudgetStatus } from '@finance/shared';
import { MONTH, YEAR, strictObject } from './data.js';
import type { ToolDef, ToolDeps } from '../tool.js';

export function budgetsStatusTool(deps: ToolDeps): ToolDef<{ year: number; month: number }, BudgetStatus[]> {
  return {
    name: 'budgets_status',
    kind: 'read',
    description: 'Spending against each category budget in a month: spent, limit, percentage used and state (ok, warning, over).',
    inputSchema: strictObject({ year: YEAR, month: MONTH }),
    async run({ year, month }) {
      const [txs, budgets] = await Promise.all([deps.transactions.listLive(year), deps.budgets.list()]);
      return budgetStatus(txs, budgets, month);
    },
  };
}
