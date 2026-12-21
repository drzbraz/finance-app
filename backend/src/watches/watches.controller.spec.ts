import type { Watch } from '@finance/shared';
import type { Mocked } from 'vitest';
import { mockOf } from '../testing/mocks.js';
import type { WatchDto } from './dto/watch.dto.js';
import { WatchesController } from './watches.controller.js';
import type { WatchesService } from './watches.service.js';

describe('WatchesController', () => {
  const body: WatchDto = { name: 'Delivery', target: { kind: 'category', value: 'Delivery' }, period: 'month', condition: { kind: 'anyCharge' }, active: true };
  let service: Mocked<WatchesService>;
  let controller: WatchesController;

  beforeEach(() => {
    service = mockOf<WatchesService>();
    controller = new WatchesController(service);
  });

  it('GET /watches lists them', async () => {
    const watch: Watch = { ...body, id: 'w', createdAt: 'x' };
    service.list.mockResolvedValue([watch]);
    await expect(controller.list()).resolves.toEqual([watch]);
  });

  it('PUT /watches/:id saves the body under the URL id', async () => {
    await controller.save('w', body);
    expect(service.save).toHaveBeenCalledWith({ ...body, id: 'w' });
  });

  it('DELETE /watches/:id removes one', async () => {
    await controller.remove('w');
    expect(service.remove).toHaveBeenCalledWith('w');
  });
});
