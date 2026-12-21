import { billsForMonth, mergeRecurring, type RecurringItem } from '@finance/shared';
import { tx } from '../../testing/factories.js';
import { seededDeps, TODAY } from '../../testing/tool-deps.js';
import { billsStatusTool } from './bills-status.js';

const rent: RecurringItem = { key: 'fixed|Aluguel', type: 'fixed', description: 'Aluguel', dueDay: 5, expectedAmount: 800, active: true, removed: false };
const internet: RecurringItem = { key: 'fixed|Internet', type: 'fixed', description: 'Internet', dueDay: 25, expectedAmount: 40, active: true, removed: false };
const gym: RecurringItem = { key: 'fixed|Gym', type: 'fixed', description: 'Gym', expectedAmount: 30, active: true, removed: false };
const paidRent = tx({ id: 'r', year: 2026, month: 10, type: 'fixed', description: 'Aluguel', amount: 800, paid: true });
const txs = [paidRent];

describe('bills_status', () => {
  it('matches Contas: same buckets, amounts and order as billsForMonth', async () => {
    const stored = [rent, internet, gym];
    const rows = await billsStatusTool(seededDeps({ txs: { 2026: txs }, recurring: stored })).run({ year: 2026, month: 10 }, { today: TODAY });
    const expected = billsForMonth(txs, mergeRecurring(txs, stored, 10), 2026, 10, TODAY);
    expect(rows.map((r) => [r.key, r.bucket])).toEqual(expected.map((b) => [b.item.key, b.bucket]));
    expect(rows).toEqual([
      { key: 'fixed|Internet', description: 'Internet', type: 'fixed', amount: 40, dueDate: '2026-10-25', bucket: 'soon', recorded: false, done: false },
      { key: 'fixed|Gym', description: 'Gym', type: 'fixed', amount: 30, dueDate: null, bucket: 'later', recorded: false, done: false },
      { key: 'fixed|Aluguel', description: 'Aluguel', type: 'fixed', amount: 800, dueDate: '2026-10-05', bucket: 'done', recorded: true, done: true },
    ]);
  });

  it('is a strict read tool', () => {
    const tool = billsStatusTool(seededDeps());
    expect(tool).toMatchObject({ name: 'bills_status', kind: 'read', inputSchema: { additionalProperties: false, required: ['year', 'month'] } });
  });
});
