import { healthText, reasonText } from '../src/analytics/healthLine';

describe('healthLine', () => {
  it('renders every reason in Portuguese', () => {
    expect(reasonText({ code: 'negativeForecast', saldo: -50 })).toMatch(/^o mês fecha em -50,00\s€$/);
    expect(reasonText({ code: 'overdueBills', count: 1 })).toBe('1 conta em atraso');
    expect(reasonText({ code: 'overdueBills', count: 3 })).toBe('3 contas em atraso');
    expect(reasonText({ code: 'budgetOver', category: 'Lazer', pct: 1.25 })).toBe('Lazer passou 25% do limite');
    expect(reasonText({ code: 'budgetNear', category: 'Lazer', pct: 0.85 })).toBe('Lazer em 85% do limite');
    expect(reasonText({ code: 'chargeAlert', count: 2 })).toBe('2 cobranças suspeitas');
    expect(reasonText({ code: 'savingsBelowTarget', rate: 0.1, target: 0.3 })).toBe('poupança em 10% (meta 30%)');
    expect(reasonText({ code: 'priceRise', count: 1 })).toBe('1 assinatura subiu de preço');
    expect(reasonText({ code: 'priceRise', count: 2 })).toBe('2 assinaturas subiram de preço');
    expect(reasonText({ code: 'aheadOfUsual', amount: 340 })).toMatch(/^gastou 340,00\s€ a menos que o normal$/);
    expect(reasonText({ code: 'billsOnTrack' })).toBe('contas em dia');
  });

  it('prefixes by level and handles no reasons', () => {
    expect(healthText({ level: 'good', reasons: [] })).toBe('Tudo certo.');
    expect(healthText({ level: 'bad', reasons: [{ code: 'overdueBills', count: 1 }, { code: 'billsOnTrack' }] })).toBe('Cuidado: 1 conta em atraso · contas em dia');
    expect(healthText({ level: 'attention', reasons: [{ code: 'chargeAlert', count: 1 }] })).toBe('Atenção: 1 cobrança suspeita');
  });
});
