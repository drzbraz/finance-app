import { parseLooseNumber, projectPatrimony } from '@finance/shared';
import { useMemo, useState } from 'react';
import { useSettings, useToday, useYearTransactions } from '../hooks';
import type { ChartColors } from '../theme';
import { eur } from '../util';
import { ProjectionChart } from './charts';

const PERIODS = [12, 24, 36, 60] as const;

function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

/** Metas: where the patrimony could be, from the usual monthly saving. */
export default function Projection({ colors }: { colors: ChartColors }) {
  const settings = useSettings();
  const today = useToday();
  // History is relative to today, not to the year the page is showing.
  const thisYear = useYearTransactions(today.getFullYear());
  const lastYear = useYearTransactions(today.getFullYear() - 1);
  const [months, setMonths] = useState<(typeof PERIODS)[number]>(24);
  const [extra, setExtra] = useState('');
  const [returnPct, setReturnPct] = useState('0');
  const [rateText, setRateText] = useState<string | null>(null);

  const shownRate = rateText ?? String(settings.eurBrlRate);
  const rate = parseLooseNumber(shownRate);
  const projection = useMemo(
    () =>
      projectPatrimony({
        settings,
        txs: [...lastYear, ...thisYear],
        today,
        months,
        extraMonthly: parseLooseNumber(extra) ?? 0,
        annualReturn: (parseLooseNumber(returnPct) ?? 0) / 100,
        rate: rate && rate > 0 ? rate : undefined,
      }),
    [settings, lastYear, thisYear, today, months, extra, returnPct, rate],
  );
  const end = projection.points[projection.points.length - 1];

  return (
    <section className="card mt-4" aria-labelledby="projection-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="projection-title" className="font-semibold">Projeção</h2>
        <div className="flex gap-1" role="group" aria-label="Período">
          {PERIODS.map((p) => (
            <button key={p} className={p === months ? 'btn-primary' : 'btn'} aria-pressed={p === months} onClick={() => setMonths(p)}>{p} meses</button>
          ))}
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <label className="block"><span className="label">Extra por mês (€)</span><input className="input num mt-1" inputMode="decimal" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="0" /></label>
        <label className="block"><span className="label">Retorno anual (%)</span><input className="input num mt-1" inputMode="decimal" value={returnPct} onChange={(e) => setReturnPct(e.target.value)} /></label>
        <label className="block"><span className="label">Câmbio</span><input className="input num mt-1" inputMode="decimal" value={shownRate} onChange={(e) => setRateText(e.target.value)} /></label>
      </div>
      <div className="mt-3"><ProjectionChart data={[projection.start, ...projection.points]} colors={colors} /></div>
      <ul className="num mt-3 space-y-1 text-sm text-ink-2">
        <li>Contribuição mensal: <b className="text-ink">{eur.format(projection.monthlyContribution)}</b></li>
        <li>Total em {months} meses: <b className="text-ink">{eur.format(end.totalEUR)}</b></li>
        {settings.goalBRL > 0 && (
          <li>{projection.goalReachedAt ? <>Meta atingida em <b className="text-ink">{monthLabel(projection.goalReachedAt)}</b></> : 'A meta não é atingida no período'}</li>
        )}
      </ul>
      <p className="mt-2 text-xs text-ink-3">As contribuições vão para a parte em euros.</p>
    </section>
  );
}
