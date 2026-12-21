import {
  chargeAlerts,
  evaluateWatches,
  findSubscriptions,
  mergeRecurring,
  monthHealth,
  trends,
  type CategoryTrend,
  type ChargeAlert,
  type MonthHealth,
  type Subscription,
  type WatchHit,
} from '@finance/shared';
import { MONTH, YEAR, strictObject, yearWithPrevious } from './data.js';
import { EUR_NOTE, FRACTION_NOTE } from '../glossary.js';
import type { ToolDef, ToolDeps } from '../tool.js';

export interface AlertsResult {
  subscriptions: Subscription[];
  charges: ChargeAlert[];
  trends: CategoryTrend[];
  watches: WatchHit[];
  health: MonthHealth;
}

export function alertsTool(deps: ToolDeps): ToolDef<{ year: number; month: number }, AlertsResult> {
  return {
    name: 'alerts',
    kind: 'read',
    description:
      `What deserves attention in a month, as Início shows it: odd charges, category trends, month health, and, only for the current month (they are about now), detected subscriptions and triggered watches (Vigias). ${EUR_NOTE} ${FRACTION_NOTE}`,
    inputSchema: strictObject({ year: YEAR, month: MONTH }),
    async run({ year, month }, { today }) {
      const [{ txs, lastYear }, budgets, stored, settings, watches] = await Promise.all([
        yearWithPrevious(deps, year),
        deps.budgets.list(),
        deps.recurring.list(),
        deps.settings.get(),
        deps.watches.list(),
      ]);
      const withLastYear = [...lastYear, ...txs];
      const recurring = mergeRecurring(txs, stored, month);
      const isTodayMonth = year === today.getFullYear() && month === today.getMonth() + 1;
      // The month shown is today's, so its year and the one before are the same history "now" needs.
      return {
        subscriptions: isTodayMonth ? findSubscriptions(withLastYear, recurring, today).items : [],
        charges: chargeAlerts(withLastYear, year, month),
        trends: trends(withLastYear, budgets, year, month, today),
        watches: isTodayMonth ? evaluateWatches(watches, withLastYear, today) : [],
        health: monthHealth({ txs, prevYearTxs: lastYear, budgets, recurring, settings, year, month, today }),
      };
    },
  };
}
