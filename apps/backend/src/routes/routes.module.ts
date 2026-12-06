import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { DriverRoutesController } from './driver-routes.controller.js';
import { DriverRoutesService } from './driver-routes.service.js';
import { RoutesController } from './routes.controller.js';
import { RoutesService } from './routes.service.js';
import { ShiftsController } from './shifts.controller.js';
import { ShiftsService } from './shifts.service.js';

@Module({
  imports: [NotificationsModule],
  controllers: [RoutesController, DriverRoutesController, ShiftsController],
  providers: [RoutesService, DriverRoutesService, ShiftsService],
  exports: [RoutesService],
})
export class RoutesModule {}
