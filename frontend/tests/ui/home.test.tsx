import { db } from './fakeApi';
import Home from '../../src/pages/Home';
import { chartColors } from '../../src/theme';
import { freezeToday, resetDb, screen, seed, setup, waitFor, within } from './render';

// October 2026 (today = 22/10): income 2200, rent 700 (pending, due 25), ETF 300,
// groceries 100 spent of a 250 Mercado limit, cinema 50.
const OCT = [
  { id: 'sal', month: 10, date: '2026-10-01', description: 'Salário', amount: 2200, type: 'income' as const, category: 'Receita' },
  { id: 'rent', month: 10, date: '2026-10-25', description: 'Aluguel', amount: 700, type: 'fixed' as const, category: 'Casa', paid: false },
  { id: 'etf', month: 10, date: '2026-10-02', description: 'ETF', amount: 300, type: 'investment' as const, category: 'Investimento' },
  { id: 'merc', month: 10, date: '2026-10-10', description: 'Mercado', amount: 100, category: 'Mercado' },
  { id: 'fun', month: 10, date: '2026-10-12', description: 'cinema', amount: 50, category: 'Lazer' },
];
const SEPT = [
  { id: 's-sal', month: 9, description: 'Salário', amount: 2000, type: 'income' as const, category: 'Receita' },
  { id: 's-rent', month: 9, description: 'Aluguel', amount: 700, type: 'fixed' as const, category: 'Casa' },
  { id: 's-food', month: 9, description: 'Mercado', amount: 400, category: 'Mercado' },
];

const kpi = (label: string) => screen.getByText(label).closest('.card') as HTMLElement;

describe('Início', () => {
  beforeEach(async () => {
    freezeToday();
    await resetDb();
  });
  afterEach(() => vi.useRealTimers());

  const show = (month = 10, year = 2026) => {
    const props = { onPage: vi.fn(), onAdd: vi.fn(), onImport: vi.fn() };
    return { ...props, ...setup(<Home year={year} month={month} colors={chartColors('light')} {...props} />) };
  };

  it('an empty year invites to import or add', async () => {
    const { user, onImport, onAdd } = show(10, 2030);
    expect(await screen.findByText('Nada em 2030 ainda')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Importar planilha' }));
    await user.click(screen.getByRole('button', { name: '+ Novo lançamento' }));
    expect(onImport).toHaveBeenCalledOnce();
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it('shows the month\'s pace against the typical month and where the money went', async () => {
    await seed({ txs: [...OCT, ...SEPT] });
    show();
    // September: 400 of groceries over 30 days; by the 22nd that is 293,33 vs 150 spent.
    expect(await screen.findByText('Ritmo do mês · gastos do dia a dia')).toBeInTheDocument();
    expect(screen.getByText(/143,33\s€ abaixo do seu mês típico até hoje/)).toBeInTheDocument();
    expect(screen.getByText('Fluxo do dinheiro · Outubro')).toBeInTheDocument();
    expect(screen.getByText(/Da receita de 2200,00\s€, sobraram 1050,00\s€/)).toBeInTheDocument();
  });

  it('"Livre para gastar" = income − fixed − investments − groceries reserve − other spending', async () => {
    await seed({ txs: [...OCT, ...SEPT], budgets: [{ category: 'Mercado', monthlyLimit: 250 }], recurring: [{ key: 'fixed|Aluguel', type: 'fixed', description: 'Aluguel', dueDay: 25, active: true }] });
    const { user } = show();
    await screen.findByText('Livre para gastar');
    // 2200 − 700 − 300 − 250 − 50 = 900, over 10 days left (22 → 31).
    await waitFor(() => expect(kpi('Livre para gastar')).toHaveTextContent(/900,00\s€/));
    expect(kpi('Livre para gastar')).toHaveTextContent(/≈ 90,00\s€\/dia por 10 dia\(s\)/);

    await user.click(screen.getByRole('button', { name: /Livre para gastar/ }));
    const box = screen.getByRole('heading', { name: /Como chegamos em 900,00/ }).closest('section')!;
    const line = (label: RegExp) => within(box).getByText(label).closest('li')!;
    expect(line(/Receita do mês/)).toHaveTextContent(/\+2200,00\s€/);
    expect(line(/Contas fixas/)).toHaveTextContent(/−700,00\s€/);
    expect(line(/Investimentos/)).toHaveTextContent(/−300,00\s€/);
    expect(line(/Mercado \(reservado: seu limite\)/)).toHaveTextContent(/gasto até agora 100,00\s€.*−250,00\s€/);
    expect(line(/Outros gastos variáveis/)).toHaveTextContent(/−50,00\s€/);
  });

  it('labels the forecast as spending and warns when "Livre para gastar" is positive but the month closes negative', async () => {
    // A trip in August: 9000 / 31 + September 400 / 30 → ~151,83 €/day for the 9 days left.
    const AUG = [{ id: 'a-trip', month: 8, description: 'viagem', amount: 9000, category: 'Viagem' }];
    await seed({ txs: [...OCT, ...SEPT, ...AUG], budgets: [{ category: 'Mercado', monthlyLimit: 250 }] });
    const { user } = show();
    await waitFor(() => expect(kpi('Livre para gastar')).toHaveTextContent(/900,00\s€/));
    // 700 rent + 150 so far + ~1366,45 € expected → closes at 2200 − 300 − 2216,45.
    expect(screen.getByText(/Gastos previstos no mês: 2216,45\s€/)).toBeInTheDocument();
    const warning = screen.getByRole('status');
    expect(warning).toHaveTextContent(/sobram 900,00\s€ livres hoje.*~151,83\s€\/dia.*fecha em -316,45\s€/);

    await user.click(within(warning).getByRole('button', { name: /Ver a conta/ }));
    const box = screen.getByRole('heading', { name: /Como chegamos em 900,00/ }).closest('section')!;
    expect(box).toHaveTextContent(/não desconta o que você ainda vai gastar.*~1366,45\s€ até o fim do mês.*fecharia em -316,45\s€/);
  });

  it('no warning when the month closes positive by the average', async () => {
    await seed({ txs: [...OCT, ...SEPT], budgets: [{ category: 'Mercado', monthlyLimit: 250 }] });
    show();
    await waitFor(() => expect(kpi('Livre para gastar')).toHaveTextContent(/900,00\s€/));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('without a Mercado limit, the grocery reserve is the average of earlier months', async () => {
    await seed({ txs: [...OCT, ...SEPT] });
    const { user } = show();
    // 2200 − 700 − 300 − 400 (September average) − 50 = 750
    await waitFor(() => expect(kpi('Livre para gastar')).toHaveTextContent(/750,00\s€/));
    await user.click(screen.getByRole('button', { name: /Livre para gastar/ }));
    expect(screen.getByText(/Mercado \(reservado: sua média\)/)).toBeInTheDocument();
  });

  it('shows the overspend in red when nothing is left', async () => {
    await seed({ txs: [...OCT, { id: 'big', month: 10, description: 'dentista', amount: 1500, category: 'Saúde' }] });
    show();
    await waitFor(() => expect(kpi('Livre para gastar')).toHaveTextContent('Você já passou do que tinha livre'));
    expect(kpi('Livre para gastar').querySelector('.text-bad')).not.toBeNull();
  });

  it('a past month shows its saldo and the year-to-date balance instead', async () => {
    await seed({ txs: [...OCT, ...SEPT] });
    show(9);
    await screen.findByText('Saldo do mês');
    expect(screen.queryByText('Livre para gastar')).not.toBeInTheDocument();
    // September: 2000 − 700 − 400 = 900
    expect(kpi('Saldo do mês')).toHaveTextContent(/900,00\s€/);
    expect(kpi('Saldo do mês')).toHaveTextContent(/Acumulado no ano: 900,00\s€/);
  });

  it('"Próximas contas" lists bills due within 7 days and can mark them paid', async () => {
    await seed({ txs: [...OCT, ...SEPT], recurring: [{ key: 'fixed|Aluguel', type: 'fixed', description: 'Aluguel', dueDay: 25, active: true }] });
    const { user } = show();
    const card = (await screen.findByRole('heading', { name: 'Próximas contas' })).closest('section')!;
    // Wait for the recorded entry (700 €), not just the stored bill: only then does the check mark it paid.
    await waitFor(() => expect(within(card).getByText('Aluguel').closest('li')).toHaveTextContent(/700,00\s€/));
    await user.click(within(card).getByRole('checkbox', { name: 'Aluguel pago' }));
    await waitFor(async () => expect((await db.transactions.get('rent'))?.paid).toBe(true));
    await waitFor(() => expect(within(card).getByText(/Nada atrasado/)).toBeInTheDocument());
  });

  it('shows the month\'s biggest expenses and the main goal, which opens Metas', async () => {
    await seed({ txs: [...OCT, ...SEPT] });
    await db.goals.put({ id: 'g', name: 'Viagem', target: 1000, currency: 'EUR', source: 'manual', contributions: [{ date: '2026-10-01', amount: 250 }], createdAt: '2026-01-01' });
    const { user, onPage } = show();
    const top = (await screen.findByRole('heading', { name: /Maiores gastos/ })).closest('section')!;
    // Fixed bills count as expenses: rent first.
    expect(within(top).getAllByRole('listitem')[0]).toHaveTextContent('Aluguel');
    await waitFor(() => expect(kpi('Meta · Viagem')).toHaveTextContent('25%'));
    await user.click(screen.getByRole('button', { name: /Meta · Viagem/ }));
    expect(onPage).toHaveBeenCalledWith('goals');
  });

  describe('"Am I doing okay?" line', () => {
    const OK = [
      { id: 'sal', month: 10, date: '2026-10-01', description: 'Salário', amount: 2000, type: 'income' as const, category: 'Receita' },
      { id: 'rent', month: 10, date: '2026-10-25', description: 'Aluguel', amount: 100, type: 'fixed' as const, category: 'Casa', paid: false },
      { id: 'etf', month: 10, date: '2026-10-02', description: 'ETF', amount: 800, type: 'investment' as const, category: 'Investimento' },
    ];
    const RENT = { key: 'fixed|Aluguel', type: 'fixed' as const, description: 'Aluguel', dueDay: 25, active: true };
    const padaria = (id: string, date: string) => ({ id, month: 10, date, description: 'Padaria', amount: 20, category: 'Mercado' });

    it('shows "Tudo certo: …" when the month is on track', async () => {
      await seed({ txs: OK, recurring: [RENT] });
      show();
      expect(await screen.findByRole('button', { name: 'Tudo certo: contas em dia' })).toBeInTheDocument();
    });

    it('shows "Atenção: 1 cobrança suspeita" and scrolls to the cards when clicked', async () => {
      const scroll = vi.fn();
      // jsdom has no scrollIntoView; define it for this test only.
      Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scroll, configurable: true, writable: true });
      onTestFinished(() => { delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView; });
      await seed({ txs: [...OK, padaria('p1', '2026-10-05'), padaria('p2', '2026-10-06')], recurring: [RENT] });
      const { user } = show();
      const line = await screen.findByRole('button', { name: 'Atenção: 1 cobrança suspeita' });
      await user.click(line);
      expect(scroll).toHaveBeenCalledOnce();
    });

    it('shows "Cuidado: …" with an overdue bill', async () => {
      await seed({ txs: [...OK, { id: 'late', month: 10, date: '2026-10-05', description: 'Internet', amount: 30, type: 'fixed' as const, category: 'Casa', paid: false }], recurring: [RENT, { key: 'fixed|Internet', type: 'fixed' as const, description: 'Internet', dueDay: 5, active: true }] });
      show();
      expect(await screen.findByRole('button', { name: 'Cuidado: 1 conta em atraso' })).toBeInTheDocument();
    });
  });
});
