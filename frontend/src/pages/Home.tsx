import { TYPE_LABELS, cumulative, saldo, totalsByType, mergeRecurring, upcomingBills, budgetStatus, monthPace, moneyFlow, freeToSpend, goalStatus, chargeAlerts, forecastMonth, insights, monthHealth, trends, evaluateWatches, type InsightTone, byCategory, savingsRate, savingsRateYTD, topExpenses, pendingReceivables, receivableTotal, unusualCategories } from '@finance/shared';
import { useMemo, useRef, useState } from 'react';
import { healthText } from '../analytics/healthLine';
import { detectionCards, mergeCards, watchCards, type DetectionCard } from '../analytics/detectionCards';
import { categoryIcon } from '../categories';
import { CategoryBars, CumulativeChart, MoneyFlowChart, PaceChart, SavingsRateChart, SpendStackChart, type MonthRow } from '../components/charts';
import type { PageId } from '../components/layout/nav';
import { EmptyState, PaidCheck, ProgressBar } from '../components/ui';
import { useBudgets, useGoals, useSettings, useStoredRecurring, useSubscriptions, useToday, useWatches, useYearTransactions } from '../hooks';
import type { ChartColors } from '../theme';
import { brl, eur, MONTH_LABELS, MONTH_NAMES, pct } from '../util';
import { keys } from '../api/keys';
import { useQuery } from '../api/store';
import { fetchSettings, saveSettings, saveTransactions } from '../api/repo';
import { FreeBreakdown, Kpi, Section } from '../components/home/parts';
import Receivables from '../components/Receivables';
import TransactionSheet from '../components/TransactionSheet';
import SpendCalendar from '../components/SpendCalendar';
import Unusual from '../components/Unusual';

interface Props {
  year: number;
  month: number;
  colors: ChartColors;
  onPage: (p: PageId) => void;
  onAdd: () => void;
  onImport: () => void;
  /** Opens Transações on one category of the month. */
  onCategory?: (category: string) => void;
  /** Opens Relatório on a month. */
  onReport?: (year: number, month: number) => void;
}

const TONE: Record<InsightTone, string> = {
  good: 'border-good/30 bg-good/5',
  info: 'border-line bg-surface',
  warning: 'border-warn/30 bg-warn/5',
  bad: 'border-bad/30 bg-bad/5',
};

const HEALTH_TONE = {
  good: 'border-good/30 bg-good/5 text-good',
  attention: 'border-warn/30 bg-warn/5 text-warn',
  bad: 'border-bad/30 bg-bad/5 text-bad',
} as const;

/** What clicking a detection card does: open its entry, or go to Contas. */
function cardAction(c: DetectionCard, open: (id: string) => void, onPage: (p: PageId) => void): (() => void) | undefined {
  if (c.transactionId) return () => open(c.transactionId!);
  if (c.page) return () => onPage(c.page!);
  return undefined;
}

export default function Home({ year, month, colors, onPage, onAdd, onImport, onCategory, onReport }: Props) {
  const txs = useYearTransactions(year);
  // January compares with the end of last year.
  const lastYear = useYearTransactions(year - 1);
  const today = useToday();
  // "Próximas contas" is about today, whatever year is selected.
  const todayYear = today.getFullYear();
  const todayTxs = useYearTransactions(todayYear);
  const todayNextYear = useYearTransactions(todayYear + 1);
  const todayLastYear = useYearTransactions(todayYear - 1);
  const settings = useSettings();
  // Without the stored settings the banner could flash for a report already dealt with.
  const settingsLoaded = useQuery(keys.settings, fetchSettings) !== undefined;
  const budgets = useBudgets();
  const goals = useGoals();
  const watches = useWatches();
  const stored = useStoredRecurring();
  const [catScope, setCatScope] = useState<'month' | 'year'>('month');
  const [showFree, setShowFree] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const subscriptions = useSubscriptions();
  const cardsRef = useRef<HTMLDivElement>(null);

  const t = useMemo(() => totalsByType(txs), [txs]);
  const recurring = useMemo(() => mergeRecurring(txs, stored, month), [txs, stored, month]);
  // The typical month looks at the last 3 months, across the year boundary in January.
  const withLastYear = useMemo(() => [...lastYear, ...txs], [lastYear, txs]);
  const forecast = forecastMonth(withLastYear, recurring, year, month, today);
  const free = freeToSpend(txs, recurring, budgets, year, month, today);
  const isTodayMonth = year === todayYear && month === today.getMonth() + 1;
  const cards = mergeCards(
    insights({ txs, prevYearTxs: lastYear, budgets, recurring, settings, year, month, today }),
    detectionCards({
      alerts: chargeAlerts(withLastYear, year, month),
      // Subscriptions are about now: only on today's month (Contas always shows them).
      subscriptions: isTodayMonth ? subscriptions.items : [],
      trends: trends(withLastYear, budgets, year, month, today),
    }),
    // Watches are about now (like subscriptions): only on today's month, over today's year.
    isTodayMonth ? watchCards(evaluateWatches(watches, [...todayLastYear, ...todayTxs], today)) : [],
  );
  const health = monthHealth({ txs, prevYearTxs: lastYear, budgets, recurring, settings, year, month, today });
  const openedTx = opened ? withLastYear.find((t) => t.id === opened) : undefined;
  const rates = savingsRate(t);
  const ytd = savingsRateYTD(t, month);
  const bal = saldo(t);
  const cum = cumulative(bal);
  // Last month with real amounts: zero-amount placeholders do not extend the lines.
  const lastMonth = Math.max(0, ...txs.filter((x) => x.amount !== 0).map((x) => x.month));
  const budgetRows = budgetStatus(txs, budgets, month).slice(0, 4);
  // Only the upcoming card looks across the year boundary (late December → January).
  const todayRecurring = useMemo(() => mergeRecurring(todayTxs, stored, today.getMonth() + 1), [todayTxs, stored, today]);
  const upcoming = upcomingBills([...todayTxs, ...todayNextYear], todayRecurring, today).slice(0, 5);
  const mainGoal = goals[0] ? goalStatus(goals[0], settings, t, today) : null;
  const cats = byCategory(txs, catScope === 'month' ? month : undefined).slice(0, 8);
  const top = topExpenses(txs, month);
  const pace = monthPace(withLastYear, year, month, today);
  const flow = moneyFlow(txs, month);
  const unusual = useMemo(() => unusualCategories(withLastYear, year, month), [withLastYear, year, month]);
  const pending = pendingReceivables(txs);
  // A past month's saldo also waits for what others still owe from it.
  const monthSaldo = bal[month - 1] - receivableTotal(txs, month);
  const recent = [...txs].sort((a, b) => (b.updatedAt ?? b.date ?? '').localeCompare(a.updatedAt ?? a.date ?? '')).slice(0, 5);

  // "O relatório de <mês> está pronto": once per month, when the month before today has entries.
  const thisMonthKey = `${todayYear}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const reportYear = today.getMonth() === 0 ? todayYear - 1 : todayYear;
  const reportMonth = today.getMonth() === 0 ? 12 : today.getMonth();
  const reportReady =
    settingsLoaded &&
    settings.lastReportSeen !== thisMonthKey &&
    [...todayLastYear, ...todayTxs].some((x) => x.year === reportYear && x.month === reportMonth);

  const banner = reportReady && (
    <section aria-label="Relatório pronto" className="animate-in flex flex-wrap items-center gap-3 rounded-2xl border border-accent/30 bg-accent-soft px-4 py-3 text-sm">
      <span aria-hidden>📄</span>
      <span className="flex-1 font-medium">O relatório de {MONTH_NAMES[reportMonth - 1]} está pronto</span>
      <button
        className="btn-primary"
        onClick={() => {
          void saveSettings({ lastReportSeen: thisMonthKey });
          onReport?.(reportYear, reportMonth);
        }}
      >
        Abrir
      </button>
      <button className="btn-ghost px-2 py-1" aria-label="Fechar aviso do relatório" onClick={() => void saveSettings({ lastReportSeen: thisMonthKey })}>✕</button>
    </section>
  );

  if (txs.length === 0) {
    return (
      <div className="space-y-4">
      {banner}
      <EmptyState
        icon="👋"
        title={`Nada em ${year} ainda`}
        text="Importe a planilha do Google Sheets (ou arraste o arquivo para esta janela), ou comece adicionando um lançamento."
        action={
          <div className="flex gap-2">
            <button className="btn-primary" onClick={onImport}>Importar planilha</button>
            <button className="btn" onClick={onAdd}>+ Novo lançamento</button>
          </div>
        }
      />
      </div>
    );
  }

  const monthly: MonthRow[] = MONTH_LABELS.map((m, i) => ({
    month: m,
    rate: rates[i] === null ? null : Math.round(rates[i]! * 1000) / 10,
    fixed: t.fixed[i],
    variable: t.variable[i],
    additional: t.additional[i],
    investment: t.investment[i],
    cumulative: i < lastMonth ? cum[i] : null,
  }));
  const target = Math.round(settings.savingsRateTarget * 1000) / 10;
  const rate = rates[month - 1];

  return (
    <div className="space-y-4">
      <button
        className={`w-full rounded-2xl border px-4 py-3 text-left text-sm font-medium ${HEALTH_TONE[health.level]}`}
        onClick={() => cardsRef.current?.scrollIntoView({ behavior: 'smooth' })}
      >
        {healthText(health)}
      </button>

      {banner}
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{MONTH_NAMES[month - 1]} {year}</h1>
        <p className="text-sm text-ink-2">{forecast.isForecast ? 'Mês em andamento: previsões com base no seu ritmo.' : 'Resumo do mês.'}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {free.isCurrent ? (
          <button className="text-left" onClick={() => setShowFree(!showFree)} aria-expanded={showFree} title="Ver a conta">
            <Kpi
              label="Livre para gastar"
              value={eur.format(free.free)}
              sub={
                (free.perDay !== null ? `≈ ${eur.format(free.perDay)}/dia por ${free.daysLeft} dia(s)` : 'Você já passou do que tinha livre') +
                ' · ver a conta'
              }
              tone={free.free < 0 ? 'bad' : 'good'}
            />
          </button>
        ) : (
          <Kpi
            label="Saldo do mês"
            value={eur.format(monthSaldo)}
            sub={`Acumulado no ano: ${eur.format(cum[month - 1])}${monthSaldo !== bal[month - 1] ? ` · ${eur.format(bal[month - 1] - monthSaldo)} a receber` : ''}`}
            tone={monthSaldo < 0 ? 'bad' : 'good'}
          />
        )}
        <Kpi
          label="Gasto até agora"
          value={eur.format(forecast.spentSoFar)}
          sub={forecast.isForecast ? `Gastos previstos no mês: ${eur.format(forecast.projectedSpend)}` : `Receita: ${eur.format(t.income[month - 1])}`}
        />
        <Kpi
          label="Taxa de poupança"
          value={rate === null ? '—' : pct.format(rate)}
          sub={`No ano: ${ytd === null ? '—' : pct.format(ytd)} · meta ${pct.format(settings.savingsRateTarget)}`}
          tone={rate !== null && rate >= settings.savingsRateTarget ? 'good' : undefined}
        />
        <button className="text-left" onClick={() => onPage('goals')}>
          <Kpi
            label={mainGoal ? `Meta · ${mainGoal.goal.name}` : 'Metas'}
            value={mainGoal ? pct.format(mainGoal.progress) : 'Criar meta'}
            sub={
              mainGoal
                ? `${(mainGoal.goal.currency === 'BRL' ? brl : eur).format(mainGoal.current)} de ${(mainGoal.goal.currency === 'BRL' ? brl : eur).format(mainGoal.goal.target)}`
                : 'Defina um objetivo de poupança'
            }
          />
        </button>
      </div>

      {free.isCurrent && forecast.isForecast && free.free >= 0 && forecast.projectedSaldo < 0 && (
        <p role="status" className="rounded-2xl border border-warn/30 bg-warn/5 px-4 py-3 text-sm">
          <b>Atenção:</b> sobram {eur.format(free.free)} livres hoje, mas pela sua média de variáveis dos últimos meses
          (~{eur.format(forecast.typicalDaily)}/dia) o mês fecha em <b className="text-bad">{eur.format(forecast.projectedSaldo)}</b>.{' '}
          {!showFree && <button className="font-medium text-accent" onClick={() => setShowFree(true)}>Ver a conta →</button>}
        </p>
      )}
      {free.isCurrent && showFree && <FreeBreakdown free={free} forecast={forecast} />}

      {pending.length > 0 && (
        <Section title="A receber · Splitwise" action={<button className="btn-ghost px-2 py-1 text-xs" onClick={() => onPage('bills')}>Ver em Contas</button>}>
          <Receivables txs={txs} month={month} limit={4} onMore={() => onPage('bills')} />
        </Section>
      )}

      <div ref={cardsRef}>
      {cards.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {cards.map((c) => {
            const body = (
              <>
                <span className="text-xl" aria-hidden>{c.icon}</span>
                <div>
                  <p className="text-sm font-semibold">{c.title}</p>
                  {c.detail && <p className="mt-0.5 text-xs text-ink-2">{c.detail}</p>}
                </div>
              </>
            );
            const cls = `flex gap-3 rounded-2xl border p-4 ${TONE[c.tone]}`;
            const go = cardAction(c, setOpened, onPage);
            return go ? (
              <button key={c.id} className={`${cls} text-left transition hover:brightness-95`} onClick={go}>{body}</button>
            ) : (
              <div key={c.id} className={cls}>{body}</div>
            );
          })}
        </div>
      )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Orçamentos" action={<button className="btn-ghost px-2 py-1 text-xs" onClick={() => onPage('budgets')}>{budgetRows.length ? 'Ver todos' : 'Definir'}</button>}>
          {budgetRows.length === 0 ? (
            <p className="text-sm text-ink-2">Defina limites por categoria e acompanhe aqui. <button className="font-medium text-accent" onClick={() => onPage('budgets')}>Sugerir pela média →</button></p>
          ) : (
            <ul className="space-y-3">
              {budgetRows.map((b) => (
                <li key={b.category}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>{categoryIcon(b.category)} {b.category}{b.state !== 'ok' && <span className={`ml-2 text-xs font-semibold ${b.state === 'over' ? 'text-bad' : 'text-warn'}`}>{b.state === 'over' ? '● estourou' : '● atenção'}</span>}</span>
                    <span className="num text-ink-2">{eur.format(b.spent)} / {eur.format(b.limit)}</span>
                  </div>
                  <ProgressBar value={b.pct} tone={b.state === 'over' ? 'bad' : b.state === 'warning' ? 'warn' : 'accent'} label={b.category} />
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Próximas contas" action={<button className="btn-ghost px-2 py-1 text-xs" onClick={() => onPage('bills')}>Ver contas</button>}>
          {upcoming.length === 0 ? (
            <p className="text-sm text-ink-2">Nada atrasado nem vencendo nos próximos 7 dias. ✓</p>
          ) : (
            <ul className="divide-y divide-line">
              {upcoming.map((b) => (
                <li key={b.item.key + (b.dueDate ?? '')} className="flex items-center gap-3 py-2">
                  <PaidCheck
                    checked={b.done}
                    label={`${b.item.description} pago`}
                    onChange={() => b.txs.length ? saveTransactions(b.txs.map((x) => ({ ...x, paid: true }))) : onPage('bills')}
                  />
                  <div className="flex-1">
                    <p className="text-sm font-medium">{b.item.description}</p>
                    <p className={`text-xs ${b.bucket === 'overdue' ? 'text-bad' : 'text-ink-3'}`}>
                      {b.bucket === 'overdue' ? 'Atrasada' : 'Vence'}{b.dueDate ? ` · ${new Date(`${b.dueDate}T00:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}` : ''}
                    </p>
                  </div>
                  <span className="num text-sm">{eur.format(b.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section title={`Fora do normal · ${MONTH_NAMES[month - 1]}`}>
          <Unusual rows={unusual} isCurrent={free.isCurrent} onCategory={onCategory} />
        </Section>
        <Section title={`Calendário de gastos · ${MONTH_NAMES[month - 1]}`}>
          <SpendCalendar txs={txs} year={year} month={month} today={today} colors={colors} />
        </Section>
      </div>

      <Section title="Ritmo do mês · gastos do dia a dia">
        <p className="-mt-1 mb-2 text-sm text-ink-2">
          {pace.aheadBy === null
            ? 'Variáveis e adicionais acumulados no mês. Com meses anteriores lançados, aparece a comparação com o seu mês típico.'
            : Math.abs(pace.aheadBy) < 1
              ? `No ritmo de sempre ${pace.isCurrent ? 'até hoje' : 'neste mês'}.`
              : pace.aheadBy > 0
                ? `${eur.format(pace.aheadBy)} acima do seu mês típico ${pace.isCurrent ? 'até hoje' : 'no fim do mês'}.`
                : `${eur.format(-pace.aheadBy)} abaixo do seu mês típico ${pace.isCurrent ? 'até hoje' : 'no fim do mês'}.`}
        </p>
        <PaceChart data={pace.days} today={pace.isCurrent ? today.getDate() : null} colors={colors} />
      </Section>

      {flow && (
        <Section title={`Fluxo do dinheiro · ${MONTH_NAMES[month - 1]}`}>
          <p className="-mt-1 mb-2 text-sm text-ink-2">
            {flow.deficit > 0
              ? `Gastos e investimentos passaram a receita em ${eur.format(flow.deficit)}.`
              : `Da receita de ${eur.format(flow.income)}, sobraram ${eur.format(flow.leftOver)}.`}
          </p>
          <MoneyFlowChart flow={flow} colors={colors} />
        </Section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Para onde foi o dinheiro">
          <SpendStackChart data={monthly} colors={colors} />
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer text-ink-3">Ver em tabela</summary>
            <table className="num mt-2 w-full">
              <thead className="text-ink-3"><tr><th className="text-left">Mês</th><th className="text-right">Fixas</th><th className="text-right">Variáveis</th><th className="text-right">Adicionais</th><th className="text-right">Investido</th></tr></thead>
              <tbody>
                {monthly.filter((r) => r.fixed + r.variable + r.additional + r.investment > 0).map((r) => (
                  <tr key={r.month}><td>{r.month}</td><td className="text-right">{eur.format(r.fixed)}</td><td className="text-right">{eur.format(r.variable)}</td><td className="text-right">{eur.format(r.additional)}</td><td className="text-right">{eur.format(r.investment)}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </Section>
        <Section
          title={`Gastos por categoria · ${catScope === 'month' ? MONTH_NAMES[month - 1] : year}`}
          action={
            <div className="flex gap-1">
              {(['month', 'year'] as const).map((s) => (
                <button key={s} className={`chip ${catScope === s ? 'chip-on' : ''}`} onClick={() => setCatScope(s)}>{s === 'month' ? 'Mês' : 'Ano'}</button>
              ))}
            </div>
          }
        >
          {cats.length ? <CategoryBars data={cats} colors={colors} /> : <p className="text-sm text-ink-2">Sem despesas neste período.</p>}
        </Section>
        <Section title="Taxa de poupança por mês">
          <SavingsRateChart data={monthly} target={target} colors={colors} />
        </Section>
        <Section title="Saldo acumulado no ano">
          <CumulativeChart data={monthly} colors={colors} />
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={`Maiores gastos · ${MONTH_NAMES[month - 1]}`}>
          <ol className="space-y-2">
            {top.map((x) => (
              <li key={x.id} className="flex items-center gap-3 text-sm">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-surface-2" aria-hidden>{categoryIcon(x.category)}</span>
                <span className="flex-1 truncate">{x.description}<span className="block text-xs text-ink-3">{x.category}</span></span>
                <span className="num font-medium">{eur.format(x.amount)}</span>
              </li>
            ))}
            {!top.length && <li className="text-sm text-ink-2">Sem despesas neste mês.</li>}
          </ol>
        </Section>
        <Section title="Últimos lançamentos" action={<button className="btn-ghost px-2 py-1 text-xs" onClick={() => onPage('transactions')}>Ver todos</button>}>
          <ul className="space-y-2">
            {recent.map((x) => (
              <li key={x.id} className="flex items-center gap-3 text-sm">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-surface-2" aria-hidden>{categoryIcon(x.category)}</span>
                <span className="flex-1 truncate">{x.description}<span className="block text-xs text-ink-3">{TYPE_LABELS[x.type]} · {MONTH_LABELS[x.month - 1]}</span></span>
                <span className={`num font-medium ${x.type === 'income' ? 'text-good' : ''}`}>{x.type === 'income' ? '+' : ''}{eur.format(x.amount)}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
      {openedTx && <TransactionSheet key={openedTx.id} tx={openedTx} history={withLastYear} onClose={() => setOpened(null)} />}
    </div>
  );
}
