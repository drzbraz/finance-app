import { alertsTool } from './read/alerts.js';
import { billsStatusTool } from './read/bills-status.js';
import { budgetsStatusTool } from './read/budgets-status.js';
import { goalsStatusTool } from './read/goals-status.js';
import { monthReportTool } from './read/month-report.js';
import { projectPatrimonyTool } from './read/project-patrimony.js';
import { searchTransactionsTool } from './read/search-transactions.js';
import { settingsSummaryTool } from './read/settings-summary.js';
import { totalsTool } from './read/totals.js';
import type { ToolDef, ToolDeps } from './tool.js';

/** Injection token for the list of tools; tests replace it with their own. */
export const TOOL_REGISTRY = Symbol('TOOL_REGISTRY');

/** Every tool, built over the services it calls. */
export function buildRegistry(deps: ToolDeps): ToolDef[] {
  return [
    searchTransactionsTool(deps),
    totalsTool(deps),
    billsStatusTool(deps),
    budgetsStatusTool(deps),
    goalsStatusTool(deps),
    alertsTool(deps),
    monthReportTool(deps),
    projectPatrimonyTool(deps),
    settingsSummaryTool(deps),
  ];
}
