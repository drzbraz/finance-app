export { eur, pct, round2, MONTH_NAMES, MONTH_LABELS } from '@finance/shared';

export const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/**
 * Description for an entry saved without one. Variable/additional expenses use the importer's
 * "(sem descrição)" (export then writes no comment); fixed/income/investment lines are sheet rows,
 * so they take the category as their label.
 */
export function fallbackDescription(type: string, category: string): string {
  return type === 'variable' || type === 'additional' || !category ? '(sem descrição)' : category;
}
