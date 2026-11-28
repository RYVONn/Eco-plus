import { Module } from '@nestjs/common';
import { PricesModule } from '../prices/prices.module.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

@Module({ imports: [PricesModule], controllers: [OrdersController], providers: [OrdersService] })
export class OrdersModule {}
