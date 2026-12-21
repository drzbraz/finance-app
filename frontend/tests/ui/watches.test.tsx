import type { Watch } from '@finance/shared';
import { chartColors } from '../../src/theme';
import Home from '../../src/pages/Home';
import SettingsPage from '../../src/pages/Settings';
import { db } from './fakeApi';
import { freezeToday, resetDb, screen, seed, setup, undoToast, waitFor, within } from './render';

// Today is 22/10/2026. Delivery: 92 in October.
const DELIVERY = [
  { id: 'd1', month: 10, date: '2026-10-03', description: 'iFood', amount: 50, category: 'Delivery' },
  { id: 'd2', month: 10, date: '2026-10-10', description: 'Glovo', amount: 42, category: 'Delivery' },
];
const WATCH: Watch = {
  id: 'w1', name: 'Delivery', target: { kind: 'category', value: 'Delivery' }, period: 'month',
  condition: { kind: 'over', amount: 80 }, active: true, createdAt: '2026-10-01T00:00:00.000Z',
};

beforeEach(async () => {
  freezeToday();
  await resetDb();
});
afterEach(() => vi.useRealTimers());

describe('Vigias em Configurações', () => {
  beforeEach(() => seed({ txs: DELIVERY }));

  it('creates "Delivery > 80 €/mês" and Início shows it', async () => {
    const { user, unmount } = setup(<SettingsPage />);
    await user.click(await screen.findByRole('button', { name: '+ Nova vigia' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova vigia' });
    await user.type(within(dialog).getByLabelText('Nome'), 'Delivery');
    await user.selectOptions(within(dialog).getByLabelText('Categoria'), 'Delivery');
    await user.type(within(dialog).getByLabelText('Valor (€)'), '80');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(async () => expect(await db.watches.toArray()).toHaveLength(1));
    const [saved] = await db.watches.toArray();
    expect(saved).toMatchObject({ name: 'Delivery', target: { kind: 'category', value: 'Delivery' }, period: 'month', condition: { kind: 'over', amount: 80 }, active: true });
    expect(await screen.findByText('Passar de 80,00 € por mês')).toBeInTheDocument();
    unmount();

    setup(<Home year={2026} month={10} colors={chartColors('light')} onPage={() => {}} onAdd={() => {}} onImport={() => {}} />);
    expect(await screen.findByText('Vigia: Delivery')).toBeInTheDocument();
    expect(screen.getByText('92,00 € de 80,00 € este mês')).toBeInTheDocument();
  });

  it('validates name, value, amount and ratio', async () => {
    const { user } = setup(<SettingsPage />);
    await user.click(await screen.findByRole('button', { name: '+ Nova vigia' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova vigia' });
    const save = () => user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await save();
    expect(within(dialog).getByText('Dê um nome à vigia.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Nome'), 'X');
    await save();
    expect(within(dialog).getByText('Escolha a categoria.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: 'Texto' }));
    await save();
    expect(within(dialog).getByText('Informe o texto.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Texto'), 'uber');
    await save();
    expect(within(dialog).getByText('Informe um valor maior que zero.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: 'Acima do normal' }));
    await user.clear(within(dialog).getByLabelText('Vezes o normal'));
    await user.type(within(dialog).getByLabelText('Vezes o normal'), '0,5');
    await save();
    expect(within(dialog).getByText('O fator deve ser 1 ou mais.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: 'Qualquer cobrança' }));
    await user.click(within(dialog).getByRole('radio', { name: 'Semana' }));
    await save();
    await waitFor(async () => expect(await db.watches.toArray()).toHaveLength(1));
    expect((await db.watches.toArray())[0]).toMatchObject({ target: { kind: 'text', value: 'uber' }, period: 'week', condition: { kind: 'anyCharge' } });
  });

  it('edits a watch and toggles it inactive', async () => {
    await db.watches.put(WATCH);
    const { user } = setup(<SettingsPage />);
    await user.click(await screen.findByRole('button', { name: 'Editar vigia Delivery' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar vigia' });
    const amount = within(dialog).getByLabelText('Valor (€)');
    await user.clear(amount);
    await user.type(amount, '60');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await db.watches.get('w1'))?.condition).toEqual({ kind: 'over', amount: 60 }));
    await user.click(await screen.findByRole('checkbox', { name: 'Vigia Delivery ativa' }));
    await waitFor(async () => expect((await db.watches.get('w1'))?.active).toBe(false));
  });

  it('deletes with Desfazer', async () => {
    await db.watches.put(WATCH);
    const { user } = setup(<SettingsPage />);
    await user.click(await screen.findByRole('button', { name: 'Remover vigia Delivery' }));
    await waitFor(async () => expect(await db.watches.toArray()).toHaveLength(0));
    await undoToast(user, 'Vigia Delivery removida');
    await waitFor(async () => expect((await db.watches.get('w1'))?.name).toBe('Delivery'));
  });
});

describe('Vigias em Início', () => {
  const home = (month = 10) => setup(<Home year={2026} month={month} colors={chartColors('light')} onPage={() => {}} onAdd={() => {}} onImport={() => {}} />);
  beforeEach(() => seed({ txs: [...DELIVERY, { id: 's1', month: 9, date: '2026-09-02', description: 'iFood', amount: 20, category: 'Delivery' }] }));

  it('hides an inactive watch', async () => {
    await db.watches.put({ ...WATCH, active: false });
    home();
    await screen.findByText('Resumo do mês.', { exact: false }).catch(() => undefined);
    await screen.findByRole('heading', { name: /Outubro 2026/ });
    expect(screen.queryByText('Vigia: Delivery')).not.toBeInTheDocument();
  });

  it('shows no watch cards when viewing a past month', async () => {
    await db.watches.put(WATCH);
    const { unmount } = home();
    expect(await screen.findByText('Vigia: Delivery')).toBeInTheDocument();
    unmount();
    home(9);
    await screen.findByRole('heading', { name: /Setembro 2026/ });
    expect(screen.queryByText('Vigia: Delivery')).not.toBeInTheDocument();
  });

  it('opens the entry when the watch hit has exactly one', async () => {
    await db.watches.put({ ...WATCH, condition: { kind: 'over', amount: 45 }, target: { kind: 'text', value: 'ifood' } });
    const { user } = home();
    await user.click(await screen.findByRole('button', { name: /Vigia: Delivery/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
