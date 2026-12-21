import { NotFoundException } from '@nestjs/common';
import type { Watch } from '@finance/shared';
import type { Mocked } from 'vitest';
import { FIXED_NOW, fixedClock, mockOf } from '../testing/mocks.js';
import type { WatchesRepository } from './watches.repository.js';
import { WatchesService } from './watches.service.js';

describe('WatchesService', () => {
  let repository: Mocked<WatchesRepository>;
  let service: WatchesService;
  const watch: Watch = { id: 'w1', name: 'Delivery', target: { kind: 'category', value: 'Delivery' }, period: 'month', condition: { kind: 'over', amount: 80 }, active: true, createdAt: 'before' };
  const { createdAt: _ignored, ...input } = watch;

  beforeEach(() => {
    repository = mockOf<WatchesRepository>();
    service = new WatchesService(repository, fixedClock());
  });

  it('lists the watches', async () => {
    repository.findAll.mockResolvedValue([watch]);
    await expect(service.list()).resolves.toEqual([watch]);
  });

  it('stamps createdAt on the first save', async () => {
    repository.findByKey.mockResolvedValue(null);
    await service.save(input);
    expect(repository.save).toHaveBeenCalledWith({ ...input, createdAt: FIXED_NOW });
  });

  it('keeps the original createdAt on later saves', async () => {
    repository.findByKey.mockResolvedValue(watch);
    await service.save({ ...input, name: 'Renamed' });
    expect(repository.save).toHaveBeenCalledWith({ ...watch, name: 'Renamed', createdAt: 'before' });
  });

  it('removes a watch, or 404s when it is missing', async () => {
    repository.findByKey.mockResolvedValueOnce(watch);
    await service.remove('w1');
    expect(repository.deleteByKey).toHaveBeenCalledWith('w1');
    repository.findByKey.mockResolvedValueOnce(null);
    await expect(service.remove('nope')).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.deleteByKey).toHaveBeenCalledTimes(1);
  });
});
