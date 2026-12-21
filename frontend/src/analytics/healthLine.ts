import type { HealthReason, MonthHealth } from '@finance/shared';
import { eur, pct } from '../util';

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** One reason in plain Portuguese. */
export function reasonText(r: HealthReason): string {
  switch (r.code) {
    case 'negativeForecast':
      return `o mês fecha em ${eur.format(r.saldo)}`;
    case 'overdueBills':
      return plural(r.count, 'conta em atraso', 'contas em atraso');
    case 'budgetOver':
      return `${r.category} passou ${Math.round((r.pct - 1) * 100)}% do limite`;
    case 'budgetNear':
      return `${r.category} em ${Math.round(r.pct * 100)}% do limite`;
    case 'chargeAlert':
      return plural(r.count, 'cobrança suspeita', 'cobranças suspeitas');
    case 'savingsBelowTarget':
      return `poupança em ${pct.format(r.rate)} (meta ${pct.format(r.target)})`;
    case 'priceRise':
      return plural(r.count, 'assinatura subiu de preço', 'assinaturas subiram de preço');
    case 'aheadOfUsual':
      return `gastou ${eur.format(r.amount)} a menos que o normal`;
    case 'billsOnTrack':
      return 'contas em dia';
  }
}

const PREFIX = { good: 'Tudo certo', attention: 'Atenção', bad: 'Cuidado' } as const;

/** The "Am I doing okay?" sentence: "Atenção: 1 cobrança suspeita · poupança em 10% (meta 30%)". */
export function healthText(h: MonthHealth): string {
  return h.reasons.length ? `${PREFIX[h.level]}: ${h.reasons.map(reasonText).join(' · ')}` : `${PREFIX[h.level]}.`;
}
