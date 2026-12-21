import type { Watch } from '@finance/shared';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { WatchesRepository } from './watches.repository.js';

@Injectable()
export class WatchesService {
  constructor(
    private readonly watches: WatchesRepository,
    private readonly clock: Clock,
  ) {}

  list(): Promise<Watch[]> {
    return this.watches.findAll();
  }

  /** The server stamps `createdAt` on the first save and keeps it afterwards. */
  async save(watch: Omit<Watch, 'createdAt'>): Promise<void> {
    const existing = await this.watches.findByKey(watch.id);
    await this.watches.save({ ...watch, createdAt: existing?.createdAt ?? this.clock.isoNow() });
  }

  async remove(id: string): Promise<void> {
    if (!(await this.watches.findByKey(id))) throw new NotFoundException(`Watch ${id} not found`);
    await this.watches.deleteByKey(id);
  }
}
