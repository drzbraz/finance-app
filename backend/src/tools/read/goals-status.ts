import { goalStatus, totalsByType, type GoalStatus } from '@finance/shared';
import { strictObject } from './data.js';
import type { ToolDef, ToolDeps } from '../tool.js';

export function goalsStatusTool(deps: ToolDeps): ToolDef<Record<string, never>, GoalStatus[]> {
  return {
    name: 'goals_status',
    kind: 'read',
    description: `Every goal, using the current year's entries, with progress, what is left, the monthly amount needed for its date and the projected completion at the current pace. Each goal has a currency: amounts are in that currency (EUR unless it says BRL); progress fractions are 0-1.`,
    inputSchema: strictObject({}),
    async run(_input, { today }) {
      const [goals, settings, txs] = await Promise.all([deps.goals.list(), deps.settings.get(), deps.transactions.listLive(today.getFullYear())]);
      const totals = totalsByType(txs);
      return goals.map((g) => goalStatus(g, settings, totals, today));
    },
  };
}
