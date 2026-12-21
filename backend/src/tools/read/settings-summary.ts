import { strictObject } from './data.js';
import type { ToolDef, ToolDeps } from '../tool.js';

export interface SettingsSummary {
  eurBrlRate: number;
  patrimonyBR: number;
  patrimonyEU: number;
  reserveEUR: number;
  savingsRateTarget: number;
  goalBRL: number;
}

export function settingsSummaryTool(deps: ToolDeps): ToolDef<Record<string, never>, SettingsSummary> {
  return {
    name: 'settings_summary',
    kind: 'read',
    description: 'The money settings: eurBrlRate (BRL per EUR), patrimonyBR (BRL), patrimonyEU (EUR), reserveEUR (EUR), savingsRateTarget (fraction 0-1, 0.3 = 30% of income) and goalBRL, the patrimony goal (BRL).',
    inputSchema: strictObject({}),
    async run() {
      const { eurBrlRate, patrimonyBR, patrimonyEU, reserveEUR, savingsRateTarget, goalBRL } = await deps.settings.get();
      return { eurBrlRate, patrimonyBR, patrimonyEU, reserveEUR, savingsRateTarget, goalBRL };
    },
  };
}
