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
    description: 'The money settings: EUR/BRL rate, patrimony in BRL and EUR, emergency reserve, savings rate target and the patrimony goal in BRL.',
    inputSchema: strictObject({}),
    async run() {
      const { eurBrlRate, patrimonyBR, patrimonyEU, reserveEUR, savingsRateTarget, goalBRL } = await deps.settings.get();
      return { eurBrlRate, patrimonyBR, patrimonyEU, reserveEUR, savingsRateTarget, goalBRL };
    },
  };
}
