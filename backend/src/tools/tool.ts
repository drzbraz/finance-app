import type { BudgetsService } from '../budgets/budgets.service.js';
import type { GoalsService } from '../goals/goals.service.js';
import type { RecurringService } from '../recurring/recurring.service.js';
import type { SettingsService } from '../settings/settings.service.js';
import type { TransactionsService } from '../transactions/transactions.service.js';
import type { WatchesService } from '../watches/watches.service.js';

/** What a tool run may depend on besides its input. */
export interface ToolContext {
  /** The current time, from the Clock. */
  today: Date;
}

/**
 * One capability offered to Claude (MCP server, in-app assistant). The schema is strict:
 * `additionalProperties: false` and every property required, optional ones nullable.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ToolDef<I = any, O = unknown> {
  name: string;
  description: string;
  kind: 'read' | 'write';
  inputSchema: Record<string, unknown>;
  run(input: I, ctx: ToolContext): Promise<O>;
}

/** The services tool handlers go through (never the repositories), so answers match the screens. */
export interface ToolDeps {
  transactions: TransactionsService;
  recurring: RecurringService;
  budgets: BudgetsService;
  goals: GoalsService;
  settings: SettingsService;
  watches: WatchesService;
}
