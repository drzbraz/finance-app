import { goalStatus, totalsByType, type Goal } from '@finance/shared';
import { tx } from '../../testing/factories.js';
import { seededDeps, TODAY } from '../../testing/tool-deps.js';
import { goalsStatusTool } from './goals-status.js';

const goal: Goal = {
  id: 'g1',
  name: 'Viagem',
  target: 1000,
  currency: 'EUR',
  targetDate: '2027-04-01',
  source: 'manual',
  contributions: [{ date: '2026-08-01', amount: 250 }],
  createdAt: '2026-07-01T00:00:00.000Z',
};
const patrimony: Goal = { id: 'patrimonio', name: 'Patrimônio', target: 600000, currency: 'BRL', source: 'patrimony', contributions: [], createdAt: '2026-01-01T00:00:00.000Z' };
const txs = [tx({ year: 2026, month: 9, type: 'investment', amount: 300 }), tx({ year: 2026, month: 10, type: 'investment', amount: 500 })];
const settings = { patrimonyBR: 60000, patrimonyEU: 10000, eurBrlRate: 6 };

describe('goals_status', () => {
  it('matches the Metas screen, using today\'s year for the pace', async () => {
    const result = await goalsStatusTool(seededDeps({ txs: { 2026: txs, 2025: [tx({ year: 2025, type: 'investment', amount: 9999 })] }, goals: [goal, patrimony], settings })).run({}, { today: TODAY });
    const totals = totalsByType(txs);
    const full = { ...(await import('@finance/shared')).DEFAULT_SETTINGS, ...settings };
    expect(result).toEqual([goalStatus(goal, full, totals, TODAY), goalStatus(patrimony, full, totals, TODAY)]);
    expect(result[0]).toMatchObject({ current: 250, remaining: 750 });
  });

  it('is empty without goals', async () => {
    expect(await goalsStatusTool(seededDeps()).run({}, { today: TODAY })).toEqual([]);
  });

  it('takes no input', () => {
    expect(goalsStatusTool(seededDeps())).toMatchObject({ name: 'goals_status', kind: 'read', inputSchema: { additionalProperties: false, required: [], properties: {} } });
  });
});
