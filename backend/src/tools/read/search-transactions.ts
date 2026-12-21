import { descriptionKey, hasRealDate, type Transaction, type TxType } from '@finance/shared';
import { strictObject } from './data.js';
import { CATEGORY_NOTE, EUR_NOTE, TYPE_NOTE } from '../glossary.js';
import type { ToolDef, ToolDeps } from '../tool.js';

/** ajv-formats `date`: YYYY-MM-DD and a real calendar day (2026-02-30 is refused). */
const DATE = { type: ['string', 'null'], format: 'date' };
const TYPES = ['income', 'investment', 'fixed', 'variable', 'additional'];
const DEFAULT_LIMIT = 50;

export interface SearchInput {
  text: string | null;
  category: string | null;
  tag: string | null;
  type: TxType | null;
  from: string | null;
  to: string | null;
  minAmount: number | null;
  maxAmount: number | null;
  limit: number | null;
}

export interface FoundTransaction {
  id: string;
  year: number;
  month: number;
  date: string | null;
  description: string;
  category: string;
  tags: string[];
  type: TxType;
  amount: number;
  paid: boolean;
  /** Set when paid for a group: `amount` is only the user's share of `total`; receivedOn null = others have not paid back yet. */
  split: { people: number; total: number; receivedOn: string | null } | null;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Entries with a real date match by day; spreadsheet entries only know their month. */
function inRange(t: Transaction, from: string | null, to: string | null): boolean {
  if (hasRealDate(t)) return (!from || t.date! >= from) && (!to || t.date! <= to);
  const ym = `${t.year}-${String(t.month).padStart(2, '0')}`;
  return (!from || ym >= from.slice(0, 7)) && (!to || ym <= to.slice(0, 7));
}

function matches(t: Transaction, q: SearchInput): boolean {
  if (t.deleted) return false;
  if (q.text) {
    const key = descriptionKey(q.text);
    const found = key ? descriptionKey(t.description).includes(key) : t.description.toLowerCase().includes(q.text.toLowerCase());
    if (!found) return false;
  }
  if (q.category !== null && !same(t.category, q.category)) return false;
  if (q.tag !== null && !t.tags.some((tag) => same(tag, q.tag!))) return false;
  if (q.type !== null && t.type !== q.type) return false;
  if (!inRange(t, q.from, q.to)) return false;
  if (q.minAmount !== null && t.amount < q.minAmount) return false;
  if (q.maxAmount !== null && t.amount > q.maxAmount) return false;
  return true;
}

const newestFirst = (a: Transaction, b: Transaction) =>
  b.year - a.year || b.month - a.month || (b.date ?? '').localeCompare(a.date ?? '') || b.id.localeCompare(a.id);

export function searchTransactionsTool(deps: ToolDeps): ToolDef<SearchInput, { total: number; items: FoundTransaction[] }> {
  return {
    name: 'search_transactions',
    kind: 'read',
    description: `Find transactions (deleted ones excluded), newest first. Every filter is optional (null, and may be omitted): text matches the description by merchant name, category and tag match exactly (ignoring case), from/to are YYYY-MM-DD (entries imported from the sheet only have a month, so they match by month and their date is null), amounts are inclusive. Returns total (matches before the limit) and the first \`limit\` items (default 50, max 200). Each item has paid; when split is set, amount is only the user's share and split.total is what was paid for the group (split.receivedOn null = others have not paid back yet). ${EUR_NOTE} ${TYPE_NOTE} ${CATEGORY_NOTE}`,
    inputSchema: strictObject({
      text: { type: ['string', 'null'] },
      category: { type: ['string', 'null'] },
      tag: { type: ['string', 'null'] },
      type: { type: ['string', 'null'], enum: [...TYPES, null] },
      from: DATE,
      to: DATE,
      minAmount: { type: ['number', 'null'] },
      maxAmount: { type: ['number', 'null'] },
      limit: { type: ['integer', 'null'], minimum: 1, maximum: 200 },
    }),
    async run(input) {
      const years = (await deps.transactions.listYears()).filter(
        (y) => (!input.from || y >= Number(input.from.slice(0, 4))) && (!input.to || y <= Number(input.to.slice(0, 4))),
      );
      const all = (await Promise.all(years.map((y) => deps.transactions.listLive(y)))).flat();
      const found = all.filter((t) => matches(t, input)).sort(newestFirst);
      return {
        total: found.length,
        items: found.slice(0, input.limit ?? DEFAULT_LIMIT).map((t) => ({
          id: t.id,
          year: t.year,
          month: t.month,
          date: hasRealDate(t) ? t.date! : null,
          description: t.description,
          category: t.category,
          tags: t.tags,
          type: t.type,
          amount: t.amount,
          paid: t.paid,
          split: t.split ? { people: t.split.people, total: t.split.total, receivedOn: t.split.receivedOn ?? null } : null,
        })),
      };
    },
  };
}
