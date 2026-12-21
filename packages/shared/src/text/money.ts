export const eur = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
export const pct = new Intl.NumberFormat('pt-PT', { style: 'percent', maximumFractionDigits: 1 });

export const MONTH_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
