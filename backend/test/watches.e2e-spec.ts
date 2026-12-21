import type { NestExpressApplication } from '@nestjs/platform-express';
import { clearDatabase, closeTestApp, createTestApp } from '../src/testing/test-app.js';
import { api } from './helpers.js';

const valid = { name: 'Delivery', target: { kind: 'category', value: 'Delivery' }, period: 'month', condition: { kind: 'over', amount: 80 }, active: true };

describe('/api/watches', () => {
  let app: NestExpressApplication;
  beforeAll(async () => (app = await createTestApp()));
  beforeEach(() => clearDatabase(app));
  afterAll(() => closeTestApp(app));

  it('creates, lists, updates keeping createdAt, and deletes', async () => {
    await api(app).put('/api/watches/w1').send({ ...valid, createdAt: 'ignored', id: 'other' }).expect(204);
    const [created] = (await api(app).get('/api/watches').expect(200)).body;
    expect(created).toEqual({ ...valid, id: 'w1', createdAt: expect.any(String) });
    expect(created.createdAt).not.toBe('ignored');

    await api(app).put('/api/watches/w1').send({ ...valid, name: 'Novo', active: false, condition: { kind: 'aboveUsual', ratio: 1.5 } }).expect(204);
    const [updated] = (await api(app).get('/api/watches')).body;
    expect(updated).toEqual({ ...valid, id: 'w1', name: 'Novo', active: false, condition: { kind: 'aboveUsual', ratio: 1.5 }, createdAt: created.createdAt });

    await api(app).put('/api/watches/w2').send({ ...valid, target: { kind: 'tag', value: 'cafe' }, condition: { kind: 'anyCharge' }, period: 'week' }).expect(204);
    expect((await api(app).get('/api/watches')).body).toHaveLength(2);

    await api(app).delete('/api/watches/w1').expect(204);
    await api(app).delete('/api/watches/w1').expect(404);
    expect((await api(app).get('/api/watches')).body).toHaveLength(1);
  });

  it.each([
    ['empty name', { name: '' }],
    ['missing name', { name: undefined }],
    ['unknown target kind', { target: { kind: 'bank', value: 'x' } }],
    ['empty target value', { target: { kind: 'tag', value: '' } }],
    ['unknown period', { period: 'day' }],
    ['unknown condition kind', { condition: { kind: 'never' } }],
    ['missing condition', { condition: undefined }],
    ['over with zero amount', { condition: { kind: 'over', amount: 0 } }],
    ['over without amount', { condition: { kind: 'over' } }],
    ['aboveUsual with ratio below 1', { condition: { kind: 'aboveUsual', ratio: 0.9 } }],
    ['non-boolean active', { active: 'yes' }],
  ])('rejects %s with 400', async (_label, patch) => {
    await api(app).put('/api/watches/w1').send({ ...valid, ...patch }).expect(400);
    await api(app).get('/api/watches').expect(200, []);
  });
});
