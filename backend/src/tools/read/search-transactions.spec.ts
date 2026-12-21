import { tx } from '../../testing/factories.js';
import { seededDeps, TODAY } from '../../testing/tool-deps.js';
import { searchTransactionsTool, type SearchInput } from './search-transactions.js';

const none: SearchInput = { text: null, category: null, tag: null, type: null, from: null, to: null, minAmount: null, maxAmount: null, limit: null };

const mercadoA = tx({ id: 'a', year: 2026, month: 10, date: '2026-10-05', description: 'MERCADO Pao 123', amount: 40, category: 'Mercado', tags: ['Food'] });
const mercadoB = tx({ id: 'b', year: 2026, month: 10, date: '2026-10-15', description: 'Mercado Pao', amount: 25.5, category: 'Mercado' });
const uber = tx({ id: 'c', year: 2026, month: 9, description: 'Uber', amount: 20, category: 'Transporte', source: { sheet: 'S', cell: 'B2' }, date: '2026-09-30' });
const salary = tx({ id: 'd', year: 2025, month: 12, date: '2025-12-01', description: 'Salario', amount: 3000, type: 'income' });
const gone = tx({ id: 'e', year: 2026, month: 10, date: '2026-10-06', description: 'Mercado apagado', amount: 999, deleted: true });

const deps = () => seededDeps({ txs: { 2025: [salary], 2026: [uber, mercadoA, gone, mercadoB] } });
const run = (input: Partial<SearchInput>) => searchTransactionsTool(deps()).run({ ...none, ...input }, { today: TODAY });
const ids = (r: { items: { id: string }[] }) => r.items.map((i) => i.id);

describe('search_transactions', () => {
  it('is a strict read tool', () => {
    const tool = searchTransactionsTool(deps());
    expect(tool.name).toBe('search_transactions');
    expect(tool.kind).toBe('read');
    expect(tool.inputSchema).toMatchObject({ additionalProperties: false, required: ['text', 'category', 'tag', 'type', 'from', 'to', 'minAmount', 'maxAmount', 'limit'] });
  });

  it('lists everything newest first without deleted entries, with the shape asked for', async () => {
    const result = await run({});
    expect(ids(result)).toEqual(['b', 'a', 'c', 'd']);
    expect(result.total).toBe(4);
    expect(result.items[1]).toEqual({ id: 'a', year: 2026, month: 10, date: '2026-10-05', description: 'MERCADO Pao 123', category: 'Mercado', tags: ['Food'], type: 'variable', amount: 40, paid: true, split: null });
  });

  it('returns date null for an imported entry (its date is not real) and exposes paid and split', async () => {
    const imported = tx({ id: 'i', year: 2026, month: 9, date: '2026-09-30', source: { sheet: 'S', cell: 'B2' }, paid: false });
    const shared = tx({ id: 's', year: 2026, month: 9, split: { people: 3, total: 90, receivedOn: '2026-09-20' } });
    const open = tx({ id: 'o', year: 2026, month: 8, split: { people: 2, total: 50 } });
    const r = await searchTransactionsTool(seededDeps({ txs: { 2026: [imported, shared, open] } })).run(none, { today: TODAY });
    const byId = Object.fromEntries(r.items.map((i) => [i.id, i]));
    expect(byId.i).toMatchObject({ date: null, paid: false, split: null });
    expect(byId.s.split).toEqual({ people: 3, total: 90, receivedOn: '2026-09-20' });
    expect(byId.o.split).toEqual({ people: 2, total: 50, receivedOn: null });
  });

  it('reports null for a missing date', async () => {
    const r = await searchTransactionsTool(seededDeps({ txs: { 2026: [tx({ id: 'n', month: 3 })] } })).run(none, { today: TODAY });
    expect(r.items[0].date).toBeNull();
  });

  it('matches text by merchant key, ignoring case, digits and accents', async () => {
    expect(ids(await run({ text: 'mercado pao' }))).toEqual(['b', 'a']);
    expect(ids(await run({ text: 'SALÁRIO' }))).toEqual(['d']);
  });

  it('falls back to a plain match when the text has no letters', async () => {
    const deps2 = seededDeps({ txs: { 2026: [tx({ id: 'x', description: 'Pix 123' }), tx({ id: 'y', description: 'Other' })] } });
    const r = await searchTransactionsTool(deps2).run({ ...none, text: '123' }, { today: TODAY });
    expect(ids(r)).toEqual(['x']);
  });

  it('filters by category, tag, type and amount range (inclusive)', async () => {
    expect(ids(await run({ category: 'mercado' }))).toEqual(['b', 'a']);
    expect(ids(await run({ tag: 'food' }))).toEqual(['a']);
    expect(ids(await run({ type: 'income' }))).toEqual(['d']);
    expect(ids(await run({ minAmount: 25.5, maxAmount: 40 }))).toEqual(['b', 'a']);
    expect(ids(await run({ minAmount: 41, maxAmount: 100 }))).toEqual([]);
  });

  it('filters dates by day for real dates and by month for imported entries', async () => {
    expect(ids(await run({ from: '2026-10-10', to: '2026-10-31' }))).toEqual(['b']);
    // uber came from the sheet: its 09-30 date is not real, so only its month counts
    expect(ids(await run({ from: '2026-09-15', to: '2026-09-20' }))).toEqual(['c']);
    expect(ids(await run({ from: '2026-10-01', to: null }))).toEqual(['b', 'a']);
    expect(ids(await run({ from: null, to: '2025-12-31' }))).toEqual(['d']);
  });

  it('counts every match as total but returns only `limit` items', async () => {
    const r = await run({ limit: 2 });
    expect(r.total).toBe(4);
    expect(ids(r)).toEqual(['b', 'a']);
  });

  it('only loads the years the range covers', async () => {
    const d = deps();
    await searchTransactionsTool(d).run({ ...none, from: '2026-01-01' }, { today: TODAY });
    expect(d.transactions.listLive).toHaveBeenCalledTimes(1);
    expect(d.transactions.listLive).toHaveBeenCalledWith(2026);
  });
});
