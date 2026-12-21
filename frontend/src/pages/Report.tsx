import { mergeRecurring, monthReport } from '@finance/shared';
import { useMemo } from 'react';
import { Section } from '../components/home/parts';
import { EmptyState, PageHeader } from '../components/ui';
import { useGoals, useSettings, useStoredRecurring, useToday, useYearTransactions } from '../hooks';
import { brl, eur, MONTH_NAMES, pct } from '../util';

const signed = (n: number) => `${n > 0 ? '+' : ''}${eur.format(n)}`;

function Figure({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return (
    <div>
      <p className="label">{label}</p>
      <p className={`num mt-1 text-xl font-bold ${tone === 'bad' ? 'text-bad' : tone === 'good' ? 'text-good' : ''}`}>{value}</p>
    </div>
  );
}

/** Relatório: the month in one printable page. */
export default function Report({ year, month }: { year: number; month: number }) {
  const txs = useYearTransactions(year);
  const lastYear = useYearTransactions(year - 1);
  const stored = useStoredRecurring();
  const goals = useGoals();
  const settings = useSettings();
  const today = useToday();

  const report = useMemo(
    () => monthReport({ txs: [...lastYear, ...txs], recurring: mergeRecurring(txs, stored, month), goals, settings, year, month, today }),
    [lastYear, txs, stored, goals, settings, year, month, today],
  );
  const hasEntries = txs.some((t) => t.month === month);
  const next = month === 12 ? 1 : month + 1;

  if (!hasEntries) return <EmptyState icon="📄" title={`Nada em ${MONTH_NAMES[month - 1]} ainda`} text="O relatório aparece quando o mês tiver lançamentos." />;

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Relatório de ${MONTH_NAMES[month - 1]} ${year}`}
        subtitle="O mês em uma página."
        actions={<button className="btn print:hidden" onClick={() => window.print()}>🖨️ Imprimir</button>}
      />

      <Section title="Resumo do mês">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Figure label="Receita" value={eur.format(report.income)} />
          <Figure label="Gastos" value={eur.format(report.expenses)} />
          <Figure label="Investido" value={eur.format(report.investments)} />
          <Figure label="Saldo" value={eur.format(report.saldo)} tone={report.saldo < 0 ? 'bad' : 'good'} />
        </div>
        <p className="mt-3 text-sm text-ink-2">
          <span className="label mr-2">Poupança</span>
          <b className={report.savingsRate !== null && report.savingsRate >= report.savingsTarget ? 'text-good' : ''}>
            {report.savingsRate === null ? '—' : pct.format(report.savingsRate)}
          </b>{' '}
          · meta {pct.format(report.savingsTarget)}
        </p>
      </Section>

      <Section title="Maiores mudanças">
        {report.biggestChanges.length === 0 ? (
          <p className="text-sm text-ink-2">Sem meses anteriores para comparar.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {report.biggestChanges.map((c) => (
              <li key={c.category} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-medium">{c.category}</span>
                <span className="num text-ink-2">
                  {eur.format(c.spent)} · normal {eur.format(c.usual)} ·{' '}
                  <b className={c.delta > 0 ? 'text-bad' : 'text-good'}>{signed(c.delta)}</b>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Contas">
          <p className="text-sm">
            <b>{report.bills.paid === 1 ? '1 paga' : `${report.bills.paid} pagas`}</b>
          </p>
          <p className={`mt-1 text-sm ${report.bills.missed.length ? 'text-bad' : 'text-ink-2'}`}>
            {report.bills.missed.length ? `Em falta: ${report.bills.missed.join(', ')}` : 'Nenhuma conta em falta. ✓'}
          </p>
        </Section>

        <Section title="A receber">
          <p className="text-sm text-ink-2">
            {report.receivablesOutstanding > 0 ? (
              <>Ainda devem a você <b className="num text-ink">{eur.format(report.receivablesOutstanding)}</b> deste mês.</>
            ) : (
              'Nada a receber deste mês.'
            )}
          </p>
        </Section>

        <Section title="Assinaturas">
          <p className="text-sm text-ink-2">
            {report.subscriptionsYearly > 0 ? (
              <>Suas assinaturas somam <b className="num text-ink">{eur.format(report.subscriptionsYearly)}</b> por ano.</>
            ) : (
              'Nenhuma assinatura detectada.'
            )}
          </p>
        </Section>

        <Section title="Metas">
          {report.goals.length === 0 ? (
            <p className="text-sm text-ink-2">Nenhuma meta criada.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {report.goals.map((g) => {
                const fmt = g.goal.currency === 'BRL' ? brl : eur;
                return (
                  <li key={g.goal.id} className="flex justify-between gap-2">
                    <span>{g.goal.name}</span>
                    <span className="num text-ink-2">{pct.format(g.progress)} · {fmt.format(g.current)} de {fmt.format(g.goal.target)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>

      <Section title="Próximo mês">
        <p className="-mt-1 mb-3 text-sm text-ink-2">O que esperar de {MONTH_NAMES[next - 1]}, pelas suas contas e pelo seu ritmo habitual.</p>
        <div className="grid grid-cols-3 gap-4">
          <Figure label="Receita esperada" value={eur.format(report.nextMonth.expectedIncome)} />
          <Figure label="Gastos esperados" value={eur.format(report.nextMonth.expectedSpend)} />
          <Figure label="Saldo esperado" value={eur.format(report.nextMonth.expectedSaldo)} tone={report.nextMonth.expectedSaldo < 0 ? 'bad' : 'good'} />
        </div>
      </Section>
    </div>
  );
}
