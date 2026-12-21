import { billsForMonth, mergeRecurring, type TxType } from '@finance/shared';
import { MONTH, YEAR, strictObject } from './data.js';
import { EUR_NOTE } from '../glossary.js';
import type { ToolDef, ToolDeps } from '../tool.js';

export interface BillRow {
  key: string;
  description: string;
  type: TxType;
  amount: number;
  dueDate: string | null;
  bucket: string;
  recorded: boolean;
  done: boolean;
}

export function billsStatusTool(deps: ToolDeps): ToolDef<{ year: number; month: number }, BillRow[]> {
  return {
    name: 'bills_status',
    kind: 'read',
    description: `The recurring bills of a month as Contas shows them: amount, due date and bucket (overdue, soon, later, optional, done), overdue first. ${EUR_NOTE} dueDate is YYYY-MM-DD.`,
    inputSchema: strictObject({ year: YEAR, month: MONTH }),
    async run({ year, month }, { today }) {
      const [txs, stored] = await Promise.all([deps.transactions.listLive(year), deps.recurring.list()]);
      return billsForMonth(txs, mergeRecurring(txs, stored, month), year, month, today).map((b) => ({
        key: b.item.key,
        description: b.item.description,
        type: b.item.type,
        amount: b.amount,
        dueDate: b.dueDate ?? null,
        bucket: b.bucket,
        recorded: b.recorded,
        done: b.done,
      }));
    },
  };
}
