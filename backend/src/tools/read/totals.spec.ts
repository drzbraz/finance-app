import { totalsByType } from '@finance/shared';
import { BadRequestException } from '@nestjs/common';
import { tx } from '../../testing/factories.js';
import { seededDeps, TODAY } from '../../testing/tool-deps.js';
import { totalsTool } from './totals.js';

const entries = [
  tx({ year: 2025, month: 12, type: 'income', amount: 2000, category: 'Salario' }),
  tx({ year: 2026, month: 1, type: 'income', amount: 3000, category: 'Salario' }),
  tx({ year: 2026, month: 1, type: 'fixed', amount: 800.1, category: 'Casa' }),
  tx({ year: 2026, month: 1, type: 'variable', amount: 40.25, category: 'Mercado' }),
  tx({ year: 2026, month: 1, type: 'variable', amount: 10, category: '' }),
  tx({ year: 2026, month: 2, type: 'investment', amount: 200, category: 'Bolsa' }),
  tx({ year: 2026, month: 2, type: 'variable', amount: 99, category: 'Mercado', deleted: true }),
  tx({ year: 2026, month: 3, type: 'variable', amount: 500, category: 'Mercado' }),
];
const byYear = { 2025: entries.slice(0, 1), 2026: entries.slice(1) };
const run = (from: string, to: string, groupBy: 'month' | 'category' | 'type') =>
  totalsTool(seededDeps({ txs: byYear })).run({ from, to, groupBy }, { today: TODAY });

describe('totals', () => {
  it('groups by month across a year boundary, equal to the shared totals', async () => {
    const rows = await run('2025-12', '2026-02', 'month');
    const jan = totalsByType(entries.filter((t) => t.year === 2026 && t.month === 1 && !t.deleted));
    expect(rows).toEqual([
      { key: '2025-12', income: 2000, expenses: 0, investment: 0, saldo: 2000 },
      { key: '2026-01', income: jan.income[0], expenses: 850.35, investment: 0, saldo: 2149.65 },
      { key: '2026-02', income: 0, expenses: 0, investment: 200, saldo: -200 },
    ]);
  });

  it('groups by category, keeping uncategorised entries visible', async () => {
    expect(await run('2026-01', '2026-02', 'category')).toEqual([
      { key: '(sem categoria)', income: 0, expenses: 10, investment: 0, saldo: -10 },
      { key: 'Bolsa', income: 0, expenses: 0, investment: 200, saldo: -200 },
      { key: 'Casa', income: 0, expenses: 800.1, investment: 0, saldo: -800.1 },
      { key: 'Mercado', income: 0, expenses: 40.25, investment: 0, saldo: -40.25 },
      { key: 'Salario', income: 3000, expenses: 0, investment: 0, saldo: 3000 },
    ]);
  });

  it('groups by type', async () => {
    expect(await run('2026-01', '2026-03', 'type')).toEqual([
      { key: 'fixed', income: 0, expenses: 800.1, investment: 0, saldo: -800.1 },
      { key: 'income', income: 3000, expenses: 0, investment: 0, saldo: 3000 },
      { key: 'investment', income: 0, expenses: 0, investment: 200, saldo: -200 },
      { key: 'variable', income: 0, expenses: 550.25, investment: 0, saldo: -550.25 },
    ]);
  });

  it('is empty when nothing falls in the range', async () => {
    expect(await run('2024-01', '2024-12', 'month')).toEqual([]);
  });

  it('refuses a range that ends before it starts', async () => {
    await expect(run('2026-03', '2026-01', 'month')).rejects.toBeInstanceOf(BadRequestException);
  });
});
