import { chartColors } from '../../src/theme';
import Bills from '../../src/pages/Bills';
import Budgets from '../../src/pages/Budgets';
import Home from '../../src/pages/Home';
import Transactions from '../../src/pages/Transactions';
import { db } from './fakeApi';
import { freezeToday, resetDb, screen, seed, setup, undoToast, waitFor, within } from './render';

// Today is 22/10/2026.
// Netflix: 13,99 from May to September, 15,99 in October (a price rise, charged every month).
const NETFLIX = [5, 6, 7, 8, 9].map((m) => ({ id: `nf${m}`, month: m, date: `2026-${String(m).padStart(2, '0')}-15`, description: 'Netflix', amount: 13.99, category: 'Assinaturas' }))
  .concat([{ id: 'nf10', month: 10, date: '2026-10-15', description: 'Netflix', amount: 15.99, category: 'Assinaturas' }]);
// The same bakery charge twice, a day apart.
const DOUBLE = [
  { id: 'pad1', month: 10, date: '2026-10-08', description: 'Padaria Sol', amount: 12.5, category: 'Mercado' },
  { id: 'pad2', month: 10, date: '2026-10-09', description: 'Padaria Sol', amount: 12.5, category: 'Mercado' },
];
// Delivery grows 18% a month for 3 months (Jul → Sep).
const DELIVERY = [
  { id: 'dl6', month: 6, date: '2026-06-10', description: 'iFood', amount: 84.75, category: 'Delivery' },
  { id: 'dl7', month: 7, date: '2026-07-10', description: 'iFood', amount: 100, category: 'Delivery' },
  { id: 'dl8', month: 8, date: '2026-08-10', description: 'iFood', amount: 118, category: 'Delivery' },
  { id: 'dl9', month: 9, date: '2026-09-10', description: 'iFood', amount: 139.24, category: 'Delivery' },
];
// 90 spent on Lazer by the 22nd of a 100 limit: the month ends at ~127.
const LAZER = [{ id: 'lz1', month: 10, date: '2026-10-05', description: 'cinema', amount: 90, category: 'Lazer' }];

describe('detections on screen', () => {
  beforeEach(async () => {
    freezeToday();
    await resetDb();
  });
  afterEach(() => vi.useRealTimers());

  describe('Contas: Assinaturas', () => {
    beforeEach(() => seed({ txs: NETFLIX }));

    it('lists the subscription with the yearly total and its price rise', async () => {
      setup(<Bills year={2026} month={10} />);
      const section = (await screen.findByRole('heading', { name: 'Assinaturas' })).closest('section')!;
      expect(within(section).getByText('Netflix')).toBeInTheDocument();
      expect(within(section).getByText(/191,88\s€ por ano/, { selector: 'span' })).toBeInTheDocument();
      expect(within(section).getByText(/subiu de 13,99\s€ para 15,99\s€/)).toBeInTheDocument();
    });

    it('"Transformar em conta" confirms, converts the entries to Despesas fixas and Desfazer restores them', async () => {
      const { user } = setup(<Bills year={2026} month={10} />);
      await user.click(await screen.findByRole('button', { name: 'Transformar Netflix em conta' }));
      const dialog = await screen.findByRole('dialog', { name: 'Transformar em conta' });
      expect(within(dialog).getByText(/6 lançamento\(s\) deste ano passam para Despesas fixas; os de anos anteriores ficam como estão/)).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Transformar' }));

      await waitFor(async () => expect((await db.recurring.get('fixed|Netflix'))).toMatchObject({ type: 'fixed', expectedAmount: 15.99, dueDay: 15, active: true }));
      expect((await db.transactions.toArray()).filter((t) => t.description === 'Netflix').every((t) => t.type === 'fixed')).toBe(true);

      await undoToast(user, 'Netflix agora é uma conta fixa');
      await waitFor(async () => expect((await db.transactions.toArray()).every((t) => t.type === 'variable')).toBe(true));
      await waitFor(async () => expect((await db.recurring.get('fixed|Netflix'))?.removed).toBe(true));
    });

    it('cancelling the dialog changes nothing', async () => {
      const { user } = setup(<Bills year={2026} month={10} />);
      await user.click(await screen.findByRole('button', { name: 'Transformar Netflix em conta' }));
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(await db.recurring.get('fixed|Netflix')).toBeUndefined();
    });

    it('flags a charge duplicated in a month, one that stopped and a new one', async () => {
      // Spotify: 4 months of charges but nothing yet in October, past its usual day 1 + 7 → "parou?".
      await seed({
        txs: [
          { id: 'sp6', month: 6, date: '2026-06-01', description: 'Spotify', amount: 10, category: 'Assinaturas' },
          { id: 'sp7', month: 7, date: '2026-07-01', description: 'Spotify', amount: 10, category: 'Assinaturas' },
          { id: 'sp8', month: 8, date: '2026-08-01', description: 'Spotify', amount: 10, category: 'Assinaturas' },
          { id: 'sp9', month: 9, date: '2026-09-01', description: 'Spotify', amount: 10, category: 'Assinaturas' },
          ...[7, 8, 9, 10].map((m) => ({ id: `ds${m}`, month: m, date: `2026-${String(m).padStart(2, '0')}-12`, description: 'Disney', amount: 9, category: 'Assinaturas' })),
          { id: 'nf9b', month: 9, date: '2026-09-20', description: 'Netflix', amount: 13.99, category: 'Assinaturas' },
        ],
      });
      setup(<Bills year={2026} month={10} />);
      await screen.findByRole('heading', { name: 'Assinaturas' });
      expect(await screen.findByText('parou?')).toBeInTheDocument();
      expect(screen.getByText(/cobrada 2 vezes em setembro/)).toBeInTheDocument();
      expect(screen.getByText('nova')).toBeInTheDocument();
    });

    it('shows nothing when no charge comes back', async () => {
      await resetDb();
      await seed({ txs: [{ id: 'one', month: 10, description: 'Netflix', amount: 15 }] });
      setup(<Bills year={2026} month={10} />);
      await screen.findByText('Nenhuma conta recorrente ainda');
      expect(screen.queryByRole('heading', { name: 'Assinaturas' })).not.toBeInTheDocument();
    });
  });

  describe('Início', () => {
    const show = () => {
      const props = { onPage: vi.fn(), onAdd: vi.fn(), onImport: vi.fn() };
      return { ...props, ...setup(<Home year={2026} month={10} colors={chartColors('light')} {...props} />) };
    };

    it('a double charge gets a ⚠ card that opens the entry', async () => {
      await seed({ txs: DOUBLE });
      const { user } = show();
      await user.click(await screen.findByRole('button', { name: /Padaria Sol: cobrado 2 vezes/ }));
      const sheet = await screen.findByRole('dialog', { name: 'Editar lançamento' });
      expect(within(sheet).getByDisplayValue('Padaria Sol')).toBeInTheDocument();
    });

    it('a subscription price rise card goes to Contas', async () => {
      await seed({ txs: NETFLIX });
      const { user, onPage } = show();
      await user.click(await screen.findByRole('button', { name: /Netflix subiu de 13,99\s€ para 15,99\s€/ }));
      expect(onPage).toHaveBeenCalledWith('bills');
    });

    it('viewing a past month shows that month\'s charge alerts and no subscription cards', async () => {
      await seed({
        txs: [
          ...NETFLIX,
          { id: 'old1', year: 2025, month: 3, date: '2025-03-08', description: 'Padaria Sol', amount: 12.5, category: 'Mercado' },
          { id: 'old2', year: 2025, month: 3, date: '2025-03-09', description: 'Padaria Sol', amount: 12.5, category: 'Mercado' },
        ],
      });
      const props = { onPage: vi.fn(), onAdd: vi.fn(), onImport: vi.fn() };
      setup(<Home year={2025} month={3} colors={chartColors('light')} {...props} />);
      expect(await screen.findByRole('button', { name: /Padaria Sol: cobrado 2 vezes/ })).toBeInTheDocument();
      expect(screen.queryByText(/Netflix subiu/)).not.toBeInTheDocument();
    });

    it('in January a double charge is found against last year\'s December entry', async () => {
      await seed({
        txs: [
          { id: 'dec', year: 2026, month: 12, date: '2026-12-30', description: 'Padaria Sol', amount: 12.5, category: 'Mercado' },
          { id: 'jan', year: 2027, month: 1, date: '2027-01-01', description: 'Padaria Sol', amount: 12.5, category: 'Mercado' },
        ],
      });
      const props = { onPage: vi.fn(), onAdd: vi.fn(), onImport: vi.fn() };
      setup(<Home year={2027} month={1} colors={chartColors('light')} {...props} />);
      expect(await screen.findByRole('button', { name: /Padaria Sol: cobrado 2 vezes/ })).toBeInTheDocument();
    });

    it('shows the budget and trend cards as plain text', async () => {
      await seed({ txs: [...DELIVERY, ...LAZER], budgets: [{ category: 'Lazer', monthlyLimit: 100 }] });
      show();
      expect(await screen.findByText('Lazer deve passar do limite este mês')).toBeInTheDocument();
      expect(screen.getByText('Delivery sobe há 3 meses (+18%/mês)')).toBeInTheDocument();
    });
  });

  describe('Transações', () => {
    it('marks the entry with a charge alert with ⚠ naming the kind', async () => {
      await seed({ txs: DOUBLE });
      setup(<Transactions year={2026} month={10} onAdd={vi.fn()} onImportStatement={vi.fn()} />);
      const marks = await screen.findAllByTitle('Cobrança em dobro');
      expect(marks).toHaveLength(1);
      expect(marks[0]).toHaveTextContent('⚠');
      // On the later charge only.
      expect(marks[0].closest('[role="button"]')).toHaveTextContent('Padaria Sol');
      expect(screen.getAllByText('Padaria Sol')).toHaveLength(2);
    });

    it('marks a January double charge whose partner is in December', async () => {
      await seed({
        txs: [
          { id: 'dec', year: 2026, month: 12, date: '2026-12-30', description: 'Padaria Sol', amount: 12.5, category: 'Mercado' },
          { id: 'jan', year: 2027, month: 1, date: '2027-01-01', description: 'Padaria Sol', amount: 12.5, category: 'Mercado' },
        ],
      });
      setup(<Transactions year={2027} month={1} onAdd={vi.fn()} onImportStatement={vi.fn()} />);
      expect(await screen.findAllByTitle('Cobrança em dobro')).toHaveLength(1);
    });

    it('has no marker without an alert', async () => {
      await seed({ txs: [{ id: 'a', month: 10, date: '2026-10-08', description: 'Padaria Sol', amount: 12.5 }] });
      setup(<Transactions year={2026} month={10} onAdd={vi.fn()} onImportStatement={vi.fn()} />);
      await screen.findByText('Padaria Sol');
      expect(screen.queryByText('⚠')).not.toBeInTheDocument();
    });
  });

  describe('Orçamentos: Tendências', () => {
    it('shows rising categories and the ones heading past their limit', async () => {
      await seed({ txs: [...DELIVERY, ...LAZER], budgets: [{ category: 'Lazer', monthlyLimit: 100 }] });
      setup(<Budgets year={2026} month={10} />);
      const section = (await screen.findByRole('heading', { name: 'Tendências' })).closest('section')!;
      expect(within(section).getByText('Delivery sobe há 3 meses (+18%/mês)')).toBeInTheDocument();
      expect(within(section).getByText('Lazer deve passar do limite este mês')).toBeInTheDocument();
    });

    it('says nothing when there are no trends', async () => {
      await seed({ txs: LAZER, budgets: [{ category: 'Lazer', monthlyLimit: 500 }] });
      setup(<Budgets year={2026} month={10} />);
      await screen.findByText('Adicionar orçamento');
      expect(screen.queryByRole('heading', { name: 'Tendências' })).not.toBeInTheDocument();
    });
  });
});
