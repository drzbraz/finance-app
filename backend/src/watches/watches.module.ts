import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { WatchRecord, WatchSchema } from './watch.schema.js';
import { WatchesController } from './watches.controller.js';
import { WatchesRepository } from './watches.repository.js';
import { WatchesService } from './watches.service.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: WatchRecord.name, schema: WatchSchema }])],
  controllers: [WatchesController],
  providers: [WatchesRepository, WatchesService],
  exports: [WatchesRepository, WatchesService],
})
export class WatchesModule {}
