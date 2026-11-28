import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AlertSettingsService } from './alert-settings.service.js';
import { AlertsController } from './alerts.controller.js';
import { AlertsScheduler } from './alerts.scheduler.js';
import { AlertsService } from './alerts.service.js';

@Module({
  imports: [NotificationsModule],
  controllers: [AlertsController],
  providers: [AlertSettingsService, AlertsService, AlertsScheduler],
})
export class AlertsModule {}
