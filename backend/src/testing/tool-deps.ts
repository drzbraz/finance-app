import type { Budget, Goal, RecurringItem, Settings, Transaction, Watch } from '@finance/shared';
import { DEFAULT_SETTINGS } from '@finance/shared';
import type { ToolDeps } from '../tools/tool.js';
import { mockOf } from './mocks.js';

export interface Seed {
  /** Live entries by year. */
  txs?: Record<number, Transaction[]>;
  recurring?: RecurringItem[];
  budgets?: Budget[];
  goals?: Goal[];
  settings?: Partial<Settings>;
  watches?: Watch[];
}

/** Tool dependencies answering from in-memory data, the way the services would. */
export function seededDeps(seed: Seed = {}): ToolDeps {
  const txs = seed.txs ?? {};
  const deps = {
    transactions: mockOf<ToolDeps['transactions']>(),
    recurring: mockOf<ToolDeps['recurring']>(),
    budgets: mockOf<ToolDeps['budgets']>(),
    goals: mockOf<ToolDeps['goals']>(),
    settings: mockOf<ToolDeps['settings']>(),
    watches: mockOf<ToolDeps['watches']>(),
  };
  deps.transactions.listLive.mockImplementation(async (year: number) => txs[year] ?? []);
  deps.transactions.listYears.mockResolvedValue(Object.keys(txs).map(Number).sort((a, b) => a - b));
  deps.recurring.list.mockResolvedValue(seed.recurring ?? []);
  deps.budgets.list.mockResolvedValue(seed.budgets ?? []);
  deps.goals.list.mockResolvedValue(seed.goals ?? []);
  deps.settings.get.mockResolvedValue({ ...DEFAULT_SETTINGS, ...seed.settings });
  deps.watches.list.mockResolvedValue(seed.watches ?? []);
  return deps;
}

/** Oct 22, 2026 (local time), the day the fixed clock reports. */
export const TODAY = new Date(2026, 9, 22, 9, 30);
