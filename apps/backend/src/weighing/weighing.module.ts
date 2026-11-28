import { Module } from '@nestjs/common';
import { PricesModule } from '../prices/prices.module.js';
import { PointsModule } from '../points/points.module.js';
import { WeighingController } from './weighing.controller.js';
import { WeighingService } from './weighing.service.js';

@Module({
  imports: [PricesModule, PointsModule],
  controllers: [WeighingController],
  providers: [WeighingService],
})
export class WeighingModule {}
