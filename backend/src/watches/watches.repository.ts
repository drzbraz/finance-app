import type { Watch } from '@finance/shared';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { DocumentRepository } from '../database/document.repository.js';
import { WatchRecord } from './watch.schema.js';

@Injectable()
export class WatchesRepository extends DocumentRepository<Watch, 'id'> {
  constructor(@InjectModel(WatchRecord.name) model: Model<WatchRecord>) {
    super(model, 'id');
  }
}
