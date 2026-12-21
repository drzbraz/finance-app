import App from '../../src/App';
import Home from '../../src/pages/Home';
import Report from '../../src/pages/Report';
import { chartColors } from '../../src/theme';
import { db } from './fakeApi';
import { freezeToday, resetDb, screen, seed, setup, waitFor, within } from './render';

// Today = 22/10/2026. September is the report month: income 2000, rent 700 (paid), gym 30 (pending,
// overdue), ETF 150, groceries 400 against a usual 300, a dinner with 40 still to receive.
const SEPT = [
  { id: 's-sal', month: 9, date: '2026-09-01', description: 'Salário', amount: 2000, type: 'income' as const, category: 'Receita' },
  { id: 's-rent', month: 9, date: '2026-09-05', description: 'Aluguel', amount: 700, type: 'fixed' as const, category: 'Casa', paid: true },
  { id: 's-gym', month: 9, date: '2026-09-10', description: 'Ginásio', amount: 30, type: 'fixed' as const, category: 'Saúde', paid: false },
  { id: 's-etf', month: 9, date: '2026-09-02', description: 'ETF', amount: 150, type: 'investment' as const, category: 'Investimento' },
  { id: 's-food', month: 9, date: '2026-09-12', description: 'Compras', amount: 400, category: 'Mercado' },
  { id: 's-dinner', month: 9, date: '2026-09-20', description: 'Jantar', amount: 60, category: 'Restaurantes', split: { people: 2, total: 100 } },
];
const AUG = [
  { id: 'a-sal', month: 8, description: 'Salário', amount: 2000, type: 'income' as const, category: 'Receita' },
  { id: 'a-food', month: 8, description: 'Mercado agosto', amount: 300, category: 'Mercado' },
];
const RECURRING = [
  { key: 'fixed|Aluguel', type: 'fixed' as const, description: 'Aluguel', dueDay: 5, active: true },
  { key: 'fixed|Ginásio', type: 'fixed' as const, description: 'Ginásio', dueDay: 10, active: true },
];

beforeEach(async () => {
  freezeToday();
  await resetDb();
  window.print = vi.fn();
});
afterEach(() => vi.useRealTimers());

const section = (name: string) => screen.getByRole('region', { name });

describe('Relatório page', () => {
  const show = (month = 9) => setup(<Report year={2026} month={month} />);

  beforeEach(async () => {
    await seed({ txs: [...SEPT, ...AUG], recurring: RECURRING });
  });

  it('renders the totals, changes, bills, receivables, subscriptions, goals and next month', async () => {
    show();
    expect(await screen.findByRole('heading', { level: 1, name: 'Relatório de Setembro 2026' })).toBeInTheDocument();
    const totals = section('Resumo do mês');
    expect(totals).toHaveTextContent(/Receita2000,00\s€/);
    expect(totals).toHaveTextContent(/Gastos1190,00\s€/);
    expect(totals).toHaveTextContent(/Investido150,00\s€/);
    expect(totals).toHaveTextContent(/Saldo660,00\s€/);
    expect(totals).toHaveTextContent(/Poupança7,5%.*meta 30%/);

    // Groceries 400 against 300 in August.
    expect(section('Maiores mudanças')).toHaveTextContent(/Mercado.*400,00\s€.*normal 300,00\s€.*\+100,00\s€/);
    expect(section('Contas')).toHaveTextContent('3 pagas');
    expect(section('Contas')).toHaveTextContent('Em falta: Ginásio');
    expect(section('A receber')).toHaveTextContent(/40,00\s€/);
    expect(section('Assinaturas')).toBeInTheDocument();
    expect(section('Metas')).toBeInTheDocument();
    expect(section('Próximo mês')).toHaveTextContent(/Receita esperada/);
  });

  it('says so when nothing changed or is missing', async () => {
    await resetDb();
    await seed({ txs: AUG });
    show(8);
    expect(await screen.findByRole('heading', { level: 1, name: 'Relatório de Agosto 2026' })).toBeInTheDocument();
    expect(section('Maiores mudanças')).toHaveTextContent('Sem meses anteriores para comparar.');
    expect(section('Contas')).toHaveTextContent('Nenhuma conta em falta');
  });

  it('shows an empty state instead of sections for a month with no entries', async () => {
    show(3);
    expect(await screen.findByText('Nada em Março ainda')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Contas' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Em falta/)).not.toBeInTheDocument();
  });

  it('prints with the browser print dialog', async () => {
    const { user } = show();
    await user.click(await screen.findByRole('button', { name: /Imprimir/ }));
    expect(window.print).toHaveBeenCalledOnce();
  });
});

describe('Relatório in the app', () => {
  it('follows the month switcher', async () => {
    await seed({ txs: [...SEPT, ...AUG], recurring: RECURRING });
    window.history.replaceState(null, '', '#/report/2026/9');
    const { user } = setup(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Relatório de Setembro 2026' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Relatório de Agosto 2026' })).toBeInTheDocument();
    expect(section('Resumo do mês')).toHaveTextContent(/Receita2000,00\s€/);
    expect(section('Resumo do mês')).toHaveTextContent(/Gastos300,00\s€/);
  });

  it('has its own entry in the sidebar', async () => {
    await seed({ txs: [...SEPT, { id: 'o', month: 10, description: 'cafe', amount: 3, category: 'Restaurantes' }] });
    const { user } = setup(<App />);
    const nav = screen.getAllByRole('navigation', { name: 'Principal' })[0];
    await user.click(await within(nav).findByRole('button', { name: /Relatório/ }));
    expect(await screen.findByRole('heading', { level: 1, name: /^Relatório de/ })).toBeInTheDocument();
  });
});

describe('"Relatório pronto" banner on Início', () => {
  const show = () => {
    const props = { onPage: vi.fn(), onAdd: vi.fn(), onImport: vi.fn(), onReport: vi.fn() };
    return { ...props, ...setup(<Home year={2026} month={10} colors={chartColors('light')} {...props} />) };
  };
  const banner = () => screen.queryByText('O relatório de Setembro está pronto');
  const seen = async () => (await db.settings.get('settings'))?.lastReportSeen;

  beforeEach(async () => {
    await seed({ txs: [...SEPT, { id: 'o', month: 10, description: 'cafe', amount: 3, category: 'Restaurantes' }] });
  });

  it('offers last month\'s report; Abrir opens it and marks the month as seen', async () => {
    const { user, onReport } = show();
    expect(await screen.findByText('O relatório de Setembro está pronto')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(onReport).toHaveBeenCalledWith(2026, 9);
    await waitFor(() => expect(banner()).not.toBeInTheDocument());
    expect(await seen()).toBe('2026-10');
  });

  it('✕ dismisses it, and it stays away on the next visit', async () => {
    const first = show();
    await first.user.click(await screen.findByRole('button', { name: 'Fechar aviso do relatório' }));
    await waitFor(() => expect(banner()).not.toBeInTheDocument());
    expect(await seen()).toBe('2026-10');
    expect(first.onReport).not.toHaveBeenCalled();
    first.unmount();
    show();
    expect(await screen.findByText('Livre para gastar')).toBeInTheDocument();
    expect(banner()).not.toBeInTheDocument();
  });

  it('does not show when last month has no entries', async () => {
    await resetDb();
    await seed({ txs: [{ id: 'o', month: 10, description: 'cafe', amount: 3, category: 'Restaurantes' }] });
    show();
    expect(await screen.findByText('Livre para gastar')).toBeInTheDocument();
    expect(banner()).not.toBeInTheDocument();
  });

  it('shows it even when the selected year has no entries', async () => {
    const props = { onPage: vi.fn(), onAdd: vi.fn(), onImport: vi.fn(), onReport: vi.fn() };
    await seed({ txs: SEPT });
    setup(<Home year={2030} month={1} colors={chartColors('light')} {...props} />);
    expect(await screen.findByText('Nada em 2030 ainda')).toBeInTheDocument();
    expect(await screen.findByText('O relatório de Setembro está pronto')).toBeInTheDocument();
  });

  it('in January offers December of the year before', async () => {
    freezeToday(new Date(2027, 0, 5, 12));
    await seed({ txs: [{ id: 'dec', year: 2026, month: 12, description: 'Salário', amount: 100, type: 'income', category: 'Receita' }, { id: 'jan', year: 2027, month: 1, description: 'cafe', amount: 3, category: 'Restaurantes' }] });
    const props = { onPage: vi.fn(), onAdd: vi.fn(), onImport: vi.fn(), onReport: vi.fn() };
    const { user } = setup(<Home year={2027} month={1} colors={chartColors('light')} {...props} />);
    expect(await screen.findByText('O relatório de Dezembro está pronto')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(props.onReport).toHaveBeenCalledWith(2026, 12);
    await waitFor(async () => expect((await db.settings.get('settings'))?.lastReportSeen).toBe('2027-01'));
  });
});
