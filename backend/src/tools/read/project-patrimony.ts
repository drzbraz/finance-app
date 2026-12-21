import { projectPatrimony, type Projection } from '@finance/shared';
import { strictObject, yearWithPrevious } from './data.js';
import type { ToolDef, ToolDeps } from '../tool.js';

export interface ProjectInput {
  months: number;
  extraMonthly: number | null;
  annualReturn: number | null;
}

export function projectPatrimonyTool(deps: ToolDeps): ToolDef<ProjectInput, Projection> {
  return {
    name: 'project_patrimony',
    kind: 'read',
    description:
      'Where the patrimony could be in 12 to 60 months, from the usual monthly saving (last 6 months). extraMonthly is an extra EUR per month (null = 0); annualReturn is a fraction per year (0.05 is 5%, null = 0, minimum -0.99). Amounts are EUR.',
    inputSchema: strictObject({
      months: { type: 'integer', minimum: 12, maximum: 60 },
      extraMonthly: { type: ['number', 'null'] },
      annualReturn: { type: ['number', 'null'], minimum: -0.99 },
    }),
    async run({ months, extraMonthly, annualReturn }, { today }) {
      const [{ txs, lastYear }, settings] = await Promise.all([yearWithPrevious(deps, today.getFullYear()), deps.settings.get()]);
      return projectPatrimony({
        settings,
        txs: [...lastYear, ...txs],
        today,
        months,
        extraMonthly: extraMonthly ?? 0,
        annualReturn: annualReturn ?? 0,
      });
    },
  };
}
