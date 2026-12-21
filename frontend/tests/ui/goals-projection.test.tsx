import { DEFAULT_SETTINGS } from '@finance/shared';
import Goals from '../../src/pages/Goals';
import { chartColors } from '../../src/theme';
import { db } from './fakeApi';
import { freezeToday, resetDb, screen, seed, setup } from './render';

// Today = 22/10/2026. September left 1000 over (income 3000, expenses 2000); patrimony 5000 R$ at 5 = 1000 €
// plus 1000 €. The goal is 26500 R$ = 5300 €.
beforeEach(async () => {
  freezeToday();
  await resetDb();
  await db.settings.put({ ...DEFAULT_SETTINGS, id: 'settings', eurBrlRate: 5, patrimonyBR: 5000, patrimonyEU: 1000, goalBRL: 26500 });
  await seed({ txs: [{ month: 9, type: 'income', amount: 3000 }, { month: 9, type: 'fixed', amount: 2000 }] });
});
afterEach(() => vi.useRealTimers());

const show = () => setup(<Goals year={2026} colors={chartColors('light')} />);
const card = () => screen.getByRole('region', { name: 'Projeção' });

describe('Metas projection', () => {
  it('shows the projection with the monthly contribution, the total and the goal date', async () => {
    show();
    expect(await screen.findByRole('heading', { name: 'Projeção' })).toBeInTheDocument();
    await screen.findByText(/Contribuição mensal/);
    expect(card()).toHaveTextContent(/Contribuição mensal:\s*1000,00\s€/);
    expect(card()).toHaveTextContent(/Total em 24 meses:\s*26\s000,00\s€/);
    expect(card()).toHaveTextContent('Meta atingida em fevereiro de 2027');
    expect(card()).toHaveTextContent('As contribuições vão para a parte em euros');
    expect(screen.getByLabelText('Câmbio')).toHaveValue('5');
    expect(screen.getByLabelText('Retorno anual (%)')).toHaveValue('0');
  });

  it('switching the period updates the total', async () => {
    const { user } = show();
    await screen.findByText(/Total em 24 meses/);
    await user.click(screen.getByRole('button', { name: '60 meses' }));
    expect(card()).toHaveTextContent(/Total em 60 meses:\s*62\s000,00\s€/);
    await user.click(screen.getByRole('button', { name: '12 meses' }));
    expect(card()).toHaveTextContent(/Total em 12 meses:\s*14\s000,00\s€/);
  });

  it('+100 €/mês moves the goal date earlier', async () => {
    const { user } = show();
    await screen.findByText(/fevereiro de 2027/);
    await user.type(screen.getByLabelText('Extra por mês (€)'), '100');
    expect(card()).toHaveTextContent('Meta atingida em janeiro de 2027');
    expect(card()).toHaveTextContent(/Contribuição mensal:\s*1100,00\s€/);
  });

  it('applies the annual return and the exchange rate', async () => {
    const { user } = show();
    await screen.findByText(/Total em 24 meses/);
    await user.clear(screen.getByLabelText('Câmbio'));
    await user.type(screen.getByLabelText('Câmbio'), '10');
    // Goal 2650 €: reached already at the start, 500 + 1000 = 1500 then +1000.
    expect(card()).toHaveTextContent('Meta atingida em dezembro de 2026');
    await user.clear(screen.getByLabelText('Retorno anual (%)'));
    await user.type(screen.getByLabelText('Retorno anual (%)'), '5');
    expect(card()).toHaveTextContent(/Total em 24 meses:\s*2[6-9]\s\d{3},\d\d\s€/);
  });

  it('says so when the goal is not reached in the period', async () => {
    await db.settings.put({ ...DEFAULT_SETTINGS, id: 'settings', eurBrlRate: 5, patrimonyBR: 5000, patrimonyEU: 1000, goalBRL: 5_000_000 });
    show();
    await screen.findByText(/Total em 24 meses/);
    expect(card()).toHaveTextContent('A meta não é atingida no período');
  });

  it('hides the goal line when there is no goal', async () => {
    await db.settings.put({ ...DEFAULT_SETTINGS, id: 'settings', eurBrlRate: 5, patrimonyBR: 5000, patrimonyEU: 1000, goalBRL: 0 });
    show();
    await screen.findByText(/Total em 24 meses/);
    expect(card()).not.toHaveTextContent(/meta/i);
  });

  it('bases the history on today, whatever year the page shows', async () => {
    setup(<Goals year={2025} colors={chartColors('light')} />);
    await screen.findByText(/Total em 24 meses/);
    expect(await screen.findByText(/1000,00\s€/, { selector: 'b' })).toBeInTheDocument();
    expect(card()).toHaveTextContent(/Total em 24 meses:\s*26\s000,00\s€/);
  });

  it('accepts a decimal comma in the return', async () => {
    const { user } = show();
    await screen.findByText(/Total em 24 meses/);
    await user.clear(screen.getByLabelText('Retorno anual (%)'));
    await user.type(screen.getByLabelText('Retorno anual (%)'), '1,5');
    expect(card()).toHaveTextContent(/Total em 24 meses:\s*26\s[3-9]\d\d,\d\d\s€/);
  });

  it('falls back to the settings rate when Câmbio is emptied', async () => {
    const { user } = show();
    await screen.findByText(/Total em 24 meses/);
    await user.clear(screen.getByLabelText('Câmbio'));
    expect(card()).toHaveTextContent(/Total em 24 meses:\s*26\s000,00\s€/);
    expect(card()).toHaveTextContent('Meta atingida em fevereiro de 2027');
  });
});
