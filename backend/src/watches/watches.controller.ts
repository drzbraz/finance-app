import type { Watch } from '@finance/shared';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put } from '@nestjs/common';
import { WatchDto } from './dto/watch.dto.js';
import { WatchesService } from './watches.service.js';

@Controller('watches')
export class WatchesController {
  constructor(private readonly watches: WatchesService) {}

  @Get()
  list(): Promise<Watch[]> {
    return this.watches.list();
  }

  @Put(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  save(@Param('id') id: string, @Body() body: WatchDto): Promise<void> {
    return this.watches.save({ ...body, id });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): Promise<void> {
    return this.watches.remove(id);
  }
}
