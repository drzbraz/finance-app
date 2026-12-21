import type { RecurringItem, Subscription } from '@finance/shared';
import { useState } from 'react';
import { monthName } from '../analytics/detectionCards';
import { createBillFromSubscription, removeRecurring, restoreTransaction } from '../api/repo';
import { useToast } from './layout/Toast';
import { Modal } from './ui';
import { useSubscriptions } from '../hooks';
import { eur } from '../util';

/** "Assinaturas": day-to-day charges that come back every month, with a way to make one a fixed bill. */
export default function Subscriptions() {
  const { items, yearlyTotal, txs } = useSubscriptions();
  const toast = useToast();
  const [converting, setConverting] = useState<Subscription | null>(null);
  if (items.length === 0) return null;

  const convert = async (s: Subscription) => {
    setConverting(null);
    // The entries as they are now, so Desfazer can put them back as they were.
    const before = txs.filter((t) => s.transactionIds.includes(t.id));
    const bill: RecurringItem = { key: `fixed|${s.label}`, type: 'fixed', description: s.label, expectedAmount: s.monthly, dueDay: s.usualDay ?? undefined, active: true };
    await createBillFromSubscription({ key: s.key, description: s.label, expectedAmount: s.monthly, dueDay: s.usualDay ?? undefined, transactionIds: s.transactionIds });
    toast(`${s.label} agora é uma conta fixa`, async () => {
      await Promise.all(before.map((t) => restoreTransaction(t)));
      await removeRecurring(bill);
    });
  };

  return (
    <section className="card mb-5" aria-labelledby="subs-title">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h2 id="subs-title" className="text-sm font-semibold">Assinaturas</h2>
        <span className="num text-sm text-ink-2">{eur.format(yearlyTotal)} por ano</span>
      </div>
      <p className="mb-2 text-xs text-ink-3">Gastos do dia a dia que se repetem todo mês.</p>
      <ul className="divide-y divide-line">
        {items.map((s) => (
          <li key={s.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{s.label}</p>
              <p className="text-xs text-ink-3">
                {eur.format(s.monthly)} por mês · {eur.format(s.yearly)} por ano
                {s.priceRise && <span className="ml-2 font-semibold text-warn">subiu de {eur.format(s.priceRise.from)} para {eur.format(s.priceRise.to)}</span>}
                {s.duplicateMonth && <span className="ml-2 font-semibold text-warn">cobrada 2 vezes em {monthName(s.duplicateMonth)}</span>}
                {s.stopped && <span className="ml-2 font-semibold text-ink-2">parou?</span>}
                {s.isNew && <span className="ml-2 font-semibold text-accent">nova</span>}
              </p>
            </div>
            <button className="btn px-3 py-1 text-xs" onClick={() => setConverting(s)} aria-label={`Transformar ${s.label} em conta`}>Transformar em conta</button>
          </li>
        ))}
      </ul>
      {converting && (
        <Modal title="Transformar em conta" onClose={() => setConverting(null)}>
          <p className="text-sm">
            <b>{converting.label}</b> vira uma conta fixa de {eur.format(converting.monthly)} por mês. {converting.transactionIds.length} lançamento(s) deste ano
            passam para Despesas fixas; os de anos anteriores ficam como estão.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn" onClick={() => setConverting(null)}>Cancelar</button>
            <button className="btn-primary" onClick={() => convert(converting)}>Transformar</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
