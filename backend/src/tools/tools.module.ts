import { Module } from '@nestjs/common';
import { BudgetsModule } from '../budgets/budgets.module.js';
import { BudgetsService } from '../budgets/budgets.service.js';
import { GoalsModule } from '../goals/goals.module.js';
import { GoalsService } from '../goals/goals.service.js';
import { RecurringModule } from '../recurring/recurring.module.js';
import { RecurringService } from '../recurring/recurring.service.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SettingsService } from '../settings/settings.service.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { WatchesModule } from '../watches/watches.module.js';
import { WatchesService } from '../watches/watches.service.js';
import { TOOL_REGISTRY, buildRegistry } from './registry.js';
import { ToolsController } from './tools.controller.js';
import { ToolsService } from './tools.service.js';

@Module({
  imports: [TransactionsModule, RecurringModule, BudgetsModule, GoalsModule, SettingsModule, WatchesModule],
  controllers: [ToolsController],
  providers: [
    {
      provide: TOOL_REGISTRY,
      inject: [TransactionsService, RecurringService, BudgetsService, GoalsService, SettingsService, WatchesService],
      useFactory: (transactions: TransactionsService, recurring: RecurringService, budgets: BudgetsService, goals: GoalsService, settings: SettingsService, watches: WatchesService) =>
        buildRegistry({ transactions, recurring, budgets, goals, settings, watches }),
    },
    ToolsService,
  ],
  exports: [ToolsService],
})
export class ToolsModule {}
