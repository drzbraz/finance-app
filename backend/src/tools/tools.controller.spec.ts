import type { Mocked } from 'vitest';
import { mockOf } from '../testing/mocks.js';
import { ToolsController } from './tools.controller.js';
import type { ToolsService } from './tools.service.js';

describe('ToolsController', () => {
  let service: Mocked<ToolsService>;
  let controller: ToolsController;
  beforeEach(() => {
    service = mockOf<ToolsService>();
    controller = new ToolsController(service);
  });

  it('lists name, description, kind and schema only', () => {
    service.list.mockReturnValue([{ name: 'x', description: 'd', kind: 'read', inputSchema: { type: 'object' }, run: vi.fn() }]);
    expect(controller.list()).toEqual([{ name: 'x', description: 'd', kind: 'read', inputSchema: { type: 'object' } }]);
  });

  it('runs a tool with the body', async () => {
    service.runRead.mockResolvedValue({ ok: true });
    await expect(controller.run('x', { a: 1 })).resolves.toEqual({ ok: true });
    expect(service.runRead).toHaveBeenCalledWith('x', { a: 1 });
  });
});
