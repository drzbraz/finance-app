import { expenseTotals, round2, saldo, totalsByType, type Transaction } from '@finance/shared';
import { BadRequestException } from '@nestjs/common';
import { pad2, strictObject } from './data.js';
import { CATEGORY_NOTE, EUR_NOTE } from '../glossary.js';
import type { ToolDef, ToolDeps } from '../tool.js';

const YEAR_MONTH = { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' };

export interface TotalsInput {
  from: string;
  to: string;
  groupBy: 'month' | 'category' | 'type';
}

export interface TotalsRow {
  key: string;
  income: number;
  expenses: number;
  investment: number;
  saldo: number;
}

const sum = (values: number[]) => round2(values.reduce((a, b) => a + b, 0));

function row(key: string, txs: Transaction[]): TotalsRow {
  const t = totalsByType(txs);
  return { key, income: sum(t.income), expenses: sum(expenseTotals(t)), investment: sum(t.investment), saldo: sum(saldo(t)) };
}

export function totalsTool(deps: ToolDeps): ToolDef<TotalsInput, TotalsRow[]> {
  return {
    name: 'totals',
    kind: 'read',
    description:
      `Income, expenses (fixed + variable + additional), investment and saldo (income - expenses - investment) between two months (YYYY-MM, inclusive), grouped by month (key YYYY-MM), category or type. ${EUR_NOTE} ${CATEGORY_NOTE} The saldo here excludes pending reimbursements (splits still to receive), unlike the saldo card on Início.`,
    inputSchema: strictObject({ from: YEAR_MONTH, to: YEAR_MONTH, groupBy: { type: 'string', enum: ['month', 'category', 'type'] } }),
    async run({ from, to, groupBy }) {
      if (from > to) throw new BadRequestException('from must not be after to');
      const years = (await deps.transactions.listYears()).filter((y) => y >= Number(from.slice(0, 4)) && y <= Number(to.slice(0, 4)));
      const all = (await Promise.all(years.map((y) => deps.transactions.listLive(y)))).flat();
      const groups = new Map<string, Transaction[]>();
      for (const t of all) {
        if (t.deleted) continue;
        const ym = `${t.year}-${pad2(t.month)}`;
        if (ym < from || ym > to) continue;
        const key = groupBy === 'month' ? ym : groupBy === 'type' ? t.type : t.category || '(sem categoria)';
        groups.set(key, [...(groups.get(key) ?? []), t]);
      }
      return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, txs]) => row(key, txs));
    },
  };
}
