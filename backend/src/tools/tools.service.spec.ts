import { BadRequestException, NotFoundException } from '@nestjs/common';
import { fixedClock } from '../testing/mocks.js';
import { ToolsService } from './tools.service.js';
import type { ToolDef } from './tool.js';

const schema = { type: 'object', additionalProperties: false, required: ['n', 'label'], properties: { n: { type: 'integer', minimum: 1 }, label: { type: ['string', 'null'] } } };
const echo: ToolDef = { name: 'echo', description: 'd', kind: 'read', inputSchema: schema, run: vi.fn(async (input, ctx) => ({ input, today: ctx.today })) };
const save: ToolDef = { name: 'save', description: 'd', kind: 'write', inputSchema: schema, run: vi.fn() };

describe('ToolsService', () => {
  const service = new ToolsService([echo, save], fixedClock());

  it('lists and gets tools', () => {
    expect(service.list().map((t) => t.name)).toEqual(['echo', 'save']);
    expect(service.get('save')).toBe(save);
  });

  it('throws NotFound for an unknown name', () => {
    expect(() => service.get('nope')).toThrow(NotFoundException);
  });

  it('runs a read tool with the clock\'s today, after validating', async () => {
    const result = await service.runRead('echo', { n: 2, label: null });
    expect(result).toEqual({ input: { n: 2, label: null }, today: new Date('2026-10-22T09:30:00.000Z') });
  });

  it.each([
    ['a missing required non-nullable property', { label: 'x' }],
    ['an extra property', { n: 2, label: 'x', other: 1 }],
    ['a wrong type', { n: '2', label: 'x' }],
    ['a value below the minimum', { n: 0, label: 'x' }],
    ['no body at all', undefined],
    ['a non-object body', 'x'],
  ])('rejects %s with 400 and does not run', async (_label, input) => {
    vi.mocked(echo.run).mockClear();
    const error = await service.runRead('echo', input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({ message: expect.arrayContaining([expect.any(String)]) });
    expect(echo.run).not.toHaveBeenCalled();
  });

  it('fills omitted nullable properties with null, leaves required non-nullable ones required', async () => {
    vi.mocked(echo.run).mockClear();
    await service.runRead('echo', { n: 2 });
    expect(echo.run).toHaveBeenCalledWith({ n: 2, label: null }, expect.anything());
    await expect(service.runRead('echo', { label: 'x' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not mutate the caller\'s input and keeps a given value', async () => {
    const input = { n: 2 };
    await service.runRead('echo', input);
    expect(input).toEqual({ n: 2 });
    vi.mocked(echo.run).mockClear();
    await service.runRead('echo', { n: 2, label: 'kept' });
    expect(echo.run).toHaveBeenCalledWith({ n: 2, label: 'kept' }, expect.anything());
  });

  it('rejects impossible calendar dates (format: date)', async () => {
    const dated: ToolDef = { name: 'dated', description: 'd', kind: 'read', inputSchema: { type: 'object', additionalProperties: false, required: ['d'], properties: { d: { type: ['string', 'null'], format: 'date' } } }, run: vi.fn(async () => 1) };
    const svc = new ToolsService([dated], fixedClock());
    await expect(svc.runRead('dated', { d: '2026-02-30' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.runRead('dated', { d: '2026-02-28' })).resolves.toBe(1);
  });

  it('reports every problem, not only the first', async () => {
    const error = (await service.runRead('echo', { n: 0, label: 3 }).catch((e: unknown) => e)) as BadRequestException;
    expect((error.getResponse() as { message: string[] }).message).toHaveLength(2);
  });

  it('names the offending key when an extra property is sent', async () => {
    const error = (await service.runRead('echo', { n: 2, label: 'x', sneaky: 1 }).catch((e: unknown) => e)) as BadRequestException;
    expect((error.getResponse() as { message: string[] }).message.join(' ')).toContain('sneaky');
  });

  it('refuses to run a write tool', async () => {
    await expect(service.runRead('save', { n: 1, label: null })).rejects.toThrow('save is a write tool');
    expect(save.run).not.toHaveBeenCalled();
  });

  it('throws NotFound when running an unknown tool', async () => {
    await expect(service.runRead('nope', {})).rejects.toBeInstanceOf(NotFoundException);
  });
});
