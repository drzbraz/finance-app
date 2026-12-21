import { seededDeps, TODAY } from '../../testing/tool-deps.js';
import { settingsSummaryTool } from './settings-summary.js';

describe('settings_summary', () => {
  it('returns only the money settings, nothing else', async () => {
    const deps = seededDeps({ settings: { eurBrlRate: 6.2, patrimonyBR: 50000, patrimonyEU: 12000, reserveEUR: 5000, savingsRateTarget: 0.25, goalBRL: 900000, lastReportSeen: '2026-10', lastExportAt: { 2026: 'x' }, theme: 'dark' } });
    expect(await settingsSummaryTool(deps).run({}, { today: TODAY })).toEqual({
      eurBrlRate: 6.2,
      patrimonyBR: 50000,
      patrimonyEU: 12000,
      reserveEUR: 5000,
      savingsRateTarget: 0.25,
      goalBRL: 900000,
    });
  });

  it('takes no input', () => {
    expect(settingsSummaryTool(seededDeps())).toMatchObject({ name: 'settings_summary', kind: 'read', inputSchema: { additionalProperties: false, required: [] } });
  });
});
