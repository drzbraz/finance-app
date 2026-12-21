import type { NestExpressApplication } from '@nestjs/platform-express';
import { tx } from '../src/testing/factories.js';
import { clearDatabase, closeTestApp, createTestApp } from '../src/testing/test-app.js';
import { TOOL_REGISTRY } from '../src/tools/registry.js';
import type { ToolDef } from '../src/tools/tool.js';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { loadAppConfig } from '../src/config/app.config.js';
import { testDatabaseUri } from '../src/testing/test-app.js';
import { api } from './helpers.js';

const NAMES = ['alerts', 'bills_status', 'budgets_status', 'goals_status', 'month_report', 'project_patrimony', 'search_transactions', 'settings_summary', 'totals'];
const search = { text: null, category: null, tag: null, type: null, from: null, to: null, minAmount: null, maxAmount: null, limit: null };

describe('/api/tools', () => {
  let app: NestExpressApplication;
  beforeAll(async () => (app = await createTestApp()));
  beforeEach(() => clearDatabase(app));
  afterAll(() => closeTestApp(app));

  it('lists the tools with name, description, kind and a strict schema', async () => {
    const { body } = await api(app).get('/api/tools').expect(200);
    expect(body.map((t: { name: string }) => t.name).sort()).toEqual(NAMES);
    for (const tool of body) {
      expect(Object.keys(tool).sort()).toEqual(['description', 'inputSchema', 'kind', 'name']);
      expect(tool.kind).toBe('read');
      expect(tool.inputSchema).toMatchObject({ type: 'object', additionalProperties: false });
    }
  });

  it('runs search_transactions over stored entries', async () => {
    await api(app).put('/api/transactions/a').send(tx({ id: 'a', year: 2026, month: 10, date: '2026-10-05', description: 'Mercado Pao', amount: 40, category: 'Mercado' })).expect(200);
    await api(app).put('/api/transactions/b').send(tx({ id: 'b', year: 2026, month: 9, date: '2026-09-05', description: 'Uber', amount: 12 })).expect(200);
    const { body } = await api(app).post('/api/tools/search_transactions').send({ ...search, text: 'mercado' }).expect(200);
    expect(body).toEqual({ total: 1, items: [{ id: 'a', year: 2026, month: 10, date: '2026-10-05', description: 'Mercado Pao', category: 'Mercado', tags: [], type: 'variable', amount: 40, paid: expect.any(Boolean), split: null }] });
    const all = (await api(app).post('/api/tools/search_transactions').send({ ...search, limit: 1 }).expect(200)).body;
    expect(all.total).toBe(2);
    expect(all.items.map((i: { id: string }) => i.id)).toEqual(['a']);
  });

  it('accepts a call that omits the nullable keys', async () => {
    await api(app).put('/api/transactions/n').send(tx({ id: 'n', year: 2026, month: 10, date: '2026-10-05', description: 'Netflix', amount: 13 })).expect(200);
    const { body } = await api(app).post('/api/tools/search_transactions').send({ text: 'netflix' }).expect(200);
    expect(body.total).toBe(1);
    await api(app).post('/api/tools/project_patrimony').send({ months: 12 }).expect(200);
  });

  it('runs totals and settings_summary', async () => {
    await api(app).put('/api/transactions/a').send(tx({ id: 'a', year: 2026, month: 1, type: 'income', amount: 100 })).expect(200);
    await api(app).put('/api/transactions/b').send(tx({ id: 'b', year: 2026, month: 1, type: 'fixed', amount: 30 })).expect(200);
    const rows = (await api(app).post('/api/tools/totals').send({ from: '2026-01', to: '2026-12', groupBy: 'month' }).expect(200)).body;
    expect(rows).toEqual([{ key: '2026-01', income: 100, expenses: 30, investment: 0, saldo: 70 }]);
    const summary = (await api(app).post('/api/tools/settings_summary').send({}).expect(200)).body;
    expect(Object.keys(summary).sort()).toEqual(['eurBrlRate', 'goalBRL', 'patrimonyBR', 'patrimonyEU', 'reserveEUR', 'savingsRateTarget']);
  });

  it('runs the month tools on an empty database', async () => {
    for (const name of ['bills_status', 'budgets_status', 'alerts', 'month_report']) {
      await api(app).post(`/api/tools/${name}`).send({ year: 2026, month: 10 }).expect(200);
    }
    await api(app).post('/api/tools/goals_status').send({}).expect(200, []);
    const projection = (await api(app).post('/api/tools/project_patrimony').send({ months: 12, extraMonthly: null, annualReturn: null }).expect(200)).body;
    expect(projection.points).toHaveLength(12);
  });

  it('answers 404 for an unknown tool', async () => {
    await api(app).post('/api/tools/nope').send({}).expect(404);
  });

  it.each([
    ['a missing property', 'totals', { from: '2026-01', to: '2026-12' }],
    ['an unknown property', 'settings_summary', { extra: 1 }],
    ['a bad month', 'bills_status', { year: 2026, month: 13 }],
    ['a bad date', 'search_transactions', { ...search, from: '22/10/2026' }],
    ['an impossible date', 'search_transactions', { ...search, from: '2026-02-30' }],
    ['months over 60', 'project_patrimony', { months: 61, extraMonthly: null, annualReturn: null }],
    ['a limit over 200', 'search_transactions', { ...search, limit: 201 }],
    ['an unknown type', 'search_transactions', { ...search, type: 'other' }],
    ['months under 12', 'project_patrimony', { months: 6, extraMonthly: null, annualReturn: null }],
    ['an unknown groupBy', 'totals', { from: '2026-01', to: '2026-12', groupBy: 'day' }],
  ])('answers 400 with the problems for %s', async (_label, name, body) => {
    const res = await api(app).post(`/api/tools/${name}`).send(body).expect(400);
    expect(res.body.message.length).toBeGreaterThan(0);
  });

  it('answers 400 without a body', async () => {
    await api(app).post('/api/tools/totals').expect(400);
  });

  it('answers 400 for a range that ends before it starts', async () => {
    await api(app).post('/api/tools/totals').send({ from: '2026-05', to: '2026-01', groupBy: 'month' }).expect(400);
  });

  describe('with a write tool registered', () => {
    let withWrite: NestExpressApplication;
    const write: ToolDef = { name: 'add_transaction', description: 'd', kind: 'write', inputSchema: { type: 'object', additionalProperties: false, required: [], properties: {} }, run: vi.fn() };

    beforeAll(async () => {
      const config = loadAppConfig({ MONGO_URI: testDatabaseUri(), APP_VERSION: 'test' });
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(ConfigService)
        .useValue(new ConfigService(config))
        .overrideProvider(TOOL_REGISTRY)
        .useValue([write])
        .compile();
      withWrite = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
      configureApp(withWrite, config.bodyLimitMb);
      await withWrite.init();
    });
    afterAll(() => closeTestApp(withWrite));

    it('lists it as a write tool but refuses to run it over HTTP', async () => {
      expect((await api(withWrite).get('/api/tools').expect(200)).body[0]).toMatchObject({ name: 'add_transaction', kind: 'write' });
      const res = await api(withWrite).post('/api/tools/add_transaction').send({}).expect(400);
      expect(res.body.message).toContain('write tool');
      expect(write.run).not.toHaveBeenCalled();
    });
  });
});
