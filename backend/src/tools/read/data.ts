import type { Transaction } from '@finance/shared';
import type { ToolDeps } from '../tool.js';

export const YEAR = { type: 'integer', minimum: 1900, maximum: 2200 } as const;
export const MONTH = { type: 'integer', minimum: 1, maximum: 12 } as const;

/** Object schema in the strict style: no extra properties, all listed ones required. */
export function strictObject(properties: Record<string, unknown>): Record<string, unknown> {
  return { type: 'object', additionalProperties: false, required: Object.keys(properties), properties };
}

/** A year's live entries and the year before's (history for January and for "usual" figures). */
export async function yearWithPrevious(deps: ToolDeps, year: number): Promise<{ txs: Transaction[]; lastYear: Transaction[] }> {
  const [txs, lastYear] = await Promise.all([deps.transactions.listLive(year), deps.transactions.listLive(year - 1)]);
  return { txs, lastYear };
}

export const pad2 = (n: number): string => String(n).padStart(2, '0');
