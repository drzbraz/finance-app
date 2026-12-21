import { newId, parseLooseNumber, type Watch } from '@finance/shared';
import { useState } from 'react';
import { deleteWatch, saveWatch } from '../api/repo';
import { useCategories, useRules, useToday, useWatches, useYearTransactions } from '../hooks';
import { eur } from '../util';
import { useToast } from './layout/Toast';
import { Segmented, Sheet } from './ui';

type Kind = Watch['target']['kind'];
type Period = Watch['period'];
type Cond = Watch['condition']['kind'];

const KINDS: { value: Kind; label: string }[] = [
  { value: 'category', label: 'Categoria' },
  { value: 'tag', label: 'Tag' },
  { value: 'text', label: 'Texto' },
];
const PERIODS: { value: Period; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mês' },
  { value: 'year', label: 'Ano' },
];
const CONDITIONS: { value: Cond; label: string }[] = [
  { value: 'over', label: 'Passar de €' },
  { value: 'aboveUsual', label: 'Acima do normal' },
  { value: 'anyCharge', label: 'Qualquer cobrança' },
];
const PER = { week: 'por semana', month: 'por mês', year: 'por ano' } as const;
const NOUN = { category: 'Categoria', tag: 'Tag', text: 'Texto' } as const;
const MISSING = { category: 'Escolha a categoria.', tag: 'Informe a tag.', text: 'Informe o texto.' } as const;

/** "Passar de 80,00 € por mês", "Acima do normal (×1,5) por mês", "Qualquer cobrança por semana". */
export function ruleSummary(w: Watch): string {
  const c = w.condition;
  if (c.kind === 'over') return `Passar de ${eur.format(c.amount)} ${PER[w.period]}`;
  if (c.kind === 'aboveUsual') return `Acima do normal (×${String(c.ratio).replace('.', ',')}) ${PER[w.period]}`;
  return `Qualquer cobrança ${PER[w.period]}`;
}

function WatchSheet({ watch, onClose }: { watch: Watch | null; onClose: () => void }) {
  const rules = useRules();
  const today = useToday();
  const categories = useCategories(rules, useYearTransactions(today.getFullYear()));
  const [name, setName] = useState(watch?.name ?? '');
  const [kind, setKind] = useState<Kind>(watch?.target.kind ?? 'category');
  const [value, setValue] = useState(watch?.target.value ?? '');
  const [period, setPeriod] = useState<Period>(watch?.period ?? 'month');
  const [cond, setCond] = useState<Cond>(watch?.condition.kind ?? 'over');
  const [amount, setAmount] = useState(watch?.condition.kind === 'over' ? String(watch.condition.amount).replace('.', ',') : '');
  const [ratio, setRatio] = useState(watch?.condition.kind === 'aboveUsual' ? String(watch.condition.ratio).replace('.', ',') : '1,5');
  const [error, setError] = useState('');
  const touch = <T,>(set: (v: T) => void) => (v: T) => { set(v); setError(''); };

  const save = async () => {
    const label = name.trim();
    if (!label) return setError('Dê um nome à vigia.');
    if (!value.trim()) return setError(MISSING[kind]);
    let condition: Watch['condition'] = { kind: 'anyCharge' };
    if (cond === 'over') {
      const n = parseLooseNumber(amount);
      if (n === null || n <= 0) return setError('Informe um valor maior que zero.');
      condition = { kind: 'over', amount: n };
    } else if (cond === 'aboveUsual') {
      const r = parseLooseNumber(ratio);
      if (r === null || r < 1) return setError('O fator deve ser 1 ou mais.');
      condition = { kind: 'aboveUsual', ratio: r };
    }
    await saveWatch({ id: watch?.id ?? newId(), name: label, target: { kind, value: value.trim() }, period, condition, active: watch?.active ?? true, createdAt: watch?.createdAt ?? new Date().toISOString() });
    onClose();
  };

  return (
    <Sheet title={watch ? 'Editar vigia' : 'Nova vigia'} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="block">
          <span className="label">Nome</span>
          <input className="input mt-1" placeholder="ex.: Delivery" value={name} onChange={(e) => touch(setName)(e.target.value)} />
        </label>
        <div>
          <span className="label">Alvo</span>
          <div className="mt-1"><Segmented label="Alvo" value={kind} options={KINDS} onChange={(k) => { setKind(k); setValue(''); setError(''); }} /></div>
        </div>
        <label className="block">
          <span className="label">{NOUN[kind]}</span>
          {kind === 'category' ? (
            <select className="input mt-1" value={value} onChange={(e) => touch(setValue)(e.target.value)}>
              <option value="">Escolha…</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          ) : (
            <input className="input mt-1" value={value} placeholder={kind === 'tag' ? 'ex.: viagem' : 'ex.: uber'} onChange={(e) => touch(setValue)(e.target.value)} />
          )}
        </label>
        <div>
          <span className="label">Período</span>
          <div className="mt-1"><Segmented label="Período" value={period} options={PERIODS} onChange={setPeriod} /></div>
        </div>
        <div>
          <span className="label">Condição</span>
          <div className="mt-1"><Segmented label="Condição" value={cond} options={CONDITIONS} onChange={touch(setCond)} /></div>
        </div>
        {cond === 'over' && (
          <label className="block">
            <span className="label">Valor (€)</span>
            <input className="input num mt-1" inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => touch(setAmount)(e.target.value)} />
          </label>
        )}
        {cond === 'aboveUsual' && (
          <label className="block">
            <span className="label">Vezes o normal</span>
            <input className="input num mt-1" inputMode="decimal" value={ratio} onChange={(e) => touch(setRatio)(e.target.value)} />
          </label>
        )}
        {cond === 'aboveUsual' && (
          <p className="-mt-2 text-xs text-ink-3">O normal é a média dos 3 períodos anteriores.</p>
        )}
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn-primary">Salvar</button>
        </div>
      </form>
    </Sheet>
  );
}

/** The Vigias section of Configurações: the user's own rules that Início checks. */
export default function Watches() {
  const watches = useWatches();
  const toast = useToast();
  const [editing, setEditing] = useState<Watch | null | undefined>(undefined);

  const remove = async (w: Watch) => {
    await deleteWatch(w.id);
    toast(`Vigia ${w.name} removida`, () => saveWatch(w));
  };

  return (
    <section className="card">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Vigias</h2>
        <button className="btn" onClick={() => setEditing(null)}>+ Nova vigia</button>
      </div>
      <p className="mb-3 text-xs text-ink-3">Regras suas: o Pierre avisa no Início quando uma delas é atingida.</p>
      <ul className="divide-y divide-line text-sm">
        {watches.map((w) => (
          <li key={w.id} className="flex items-center gap-3 py-2">
            <input type="checkbox" className="h-4 w-4" checked={w.active} aria-label={`Vigia ${w.name} ativa`} onChange={() => saveWatch({ ...w, active: !w.active })} />
            <div className={`min-w-0 flex-1 ${w.active ? '' : 'opacity-50'}`}>
              <p className="truncate font-medium">{w.name}</p>
              <p className="text-xs text-ink-3"><span>{NOUN[w.target.kind]}: {w.target.value}</span> · <span>{ruleSummary(w)}</span></p>
            </div>
            <button className="btn-ghost px-2" aria-label={`Editar vigia ${w.name}`} onClick={() => setEditing(w)}>✎</button>
            <button className="btn-ghost px-2 text-ink-3 hover:text-bad" aria-label={`Remover vigia ${w.name}`} onClick={() => remove(w)}>✕</button>
          </li>
        ))}
        {!watches.length && <li className="py-2 text-ink-3">Nenhuma ainda.</li>}
      </ul>
      {editing !== undefined && <WatchSheet key={editing?.id ?? 'new'} watch={editing} onClose={() => setEditing(undefined)} />}
    </section>
  );
}
