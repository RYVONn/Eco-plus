import { Module } from '@nestjs/common';
import { RoutesModule } from '../routes/routes.module.js';
import { ScansModule } from '../scans/scans.module.js';
import { RequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';

@Module({
  imports: [ScansModule, RoutesModule],
  controllers: [RequestsController],
  providers: [RequestsService],
  exports: [RequestsService],
})
export class RequestsModule {}
