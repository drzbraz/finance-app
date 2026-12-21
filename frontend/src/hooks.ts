import { DEFAULT_SETTINGS, findSubscriptions, mergeRecurring, type Budget, type CategoryRule, type Goal, type RecurringItem, type Settings, type Subscription, type Transaction, type Watch } from '@finance/shared';
import { useEffect, useMemo, useState } from 'react';
import { keys } from './api/keys';
import {
  fetchBudgets,
  fetchGoals,
  fetchRecurring,
  fetchRules,
  fetchSettings,
  fetchTransactions,
  fetchWatches,
  fetchYears,
} from './api/repo';
import { useQuery } from './api/store';

const NONE: never[] = [];

/** The year's live transactions (the server leaves soft-deleted rows out); null = no year, nothing fetched. */
export function useYearTransactions(year: number | null): Transaction[] {
  return useYearTransactionsLoading(year) ?? NONE;
}

/** Same as useYearTransactions, but `undefined` while loading (for empty states). */
export function useYearTransactionsLoading(year: number | null): Transaction[] | undefined {
  return useQuery(year === null ? null : keys.transactions(year), () => fetchTransactions(year!));
}

/** `undefined` while loading. */
export function useYears(): number[] | undefined {
  return useQuery(keys.years, fetchYears);
}

export function useRules(): CategoryRule[] {
  return useQuery(keys.rules, fetchRules) ?? NONE;
}

export function useSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...useQuery(keys.settings, fetchSettings) };
}

export function useBudgets(): Budget[] {
  return useQuery(keys.budgets, fetchBudgets) ?? NONE;
}

export function useGoals(): Goal[] {
  return useQuery(keys.goals, fetchGoals) ?? NONE;
}

export function useWatches(): Watch[] {
  return useQuery(keys.watches, fetchWatches) ?? NONE;
}

export function useStoredRecurring(): RecurringItem[] {
  return useQuery(keys.recurring, fetchRecurring) ?? NONE;
}

export function useCategories(rules: CategoryRule[], txs: Transaction[]): string[] {
  return [...new Set([...rules.map((r) => r.category), ...txs.map((t) => t.category)].filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'pt'),
  );
}

/** Re-renders every minute so "today"-based views (bills, forecast) stay current. */
export function useToday(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Subscriptions found around today (always today's year and the one before, whichever year is on screen). */
export function useSubscriptions(): { items: Subscription[]; yearlyTotal: number; txs: Transaction[] } {
  const today = useToday();
  const year = today.getFullYear();
  const thisYear = useYearTransactions(year);
  const lastYear = useYearTransactions(year - 1);
  const stored = useStoredRecurring();
  return useMemo(() => {
    const txs = [...lastYear, ...thisYear];
    const recurring = mergeRecurring(thisYear, stored, today.getMonth() + 1);
    return { ...findSubscriptions(txs, recurring, today), txs: thisYear };
  }, [thisYear, lastYear, stored, today]);
}
