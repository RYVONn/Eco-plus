import { Module } from '@nestjs/common';
import { ExpensesModule } from '../expenses/expenses.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import { ScansModule } from '../scans/scans.module.js';
import { AdminReportPdfController } from './admin-report-pdf.controller.js';
import { AdminLiveController } from './admin-live.controller.js';
import { AdminLiveService } from './admin-live.service.js';
import { AdminOpsController } from './admin-ops.controller.js';
import { AdminSupportController } from './admin-support.controller.js';
import { AdminSupportService } from './admin-support.service.js';
import { AdminStatsController } from './admin-stats.controller.js';
import { AdminStatsService } from './admin-stats.service.js';
import { AdminAiController } from './admin-ai.controller.js';
import { AdminAiService } from './admin-ai.service.js';
import { AdminAiLabelsController } from './admin-ai-labels.controller.js';
import { AdminAiLabelsService } from './admin-ai-labels.service.js';
import { AdminProfitController } from './admin-profit.controller.js';
import { AdminProfitService } from './admin-profit.service.js';
import { AdminRequestsController } from './admin-requests.controller.js';
import { PayoutsController } from './payouts.controller.js';
import { PayoutsService } from './payouts.service.js';
import { AdminRequestsService } from './admin-requests.service.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';

@Module({
  imports: [ExpensesModule, ScansModule, RequestsModule],
  controllers: [AdminLiveController, AdminAiController, AdminAiLabelsController, AdminOpsController, AdminProfitController, AdminReportPdfController, AdminRequestsController, AdminStatsController, AdminSupportController, AdminUsersController, PayoutsController],
  providers: [AdminLiveService, AdminAiService, AdminAiLabelsService, AdminProfitService, AdminRequestsService, AdminStatsService, AdminSupportService, AdminUsersService, PayoutsService],
})
export class AdminModule {}
