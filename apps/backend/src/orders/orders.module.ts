import { Module } from '@nestjs/common';
import { InvoicesModule } from '../invoices/invoices.module.js';
import { PricesModule } from '../prices/prices.module.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

@Module({ imports: [PricesModule, InvoicesModule], controllers: [OrdersController], providers: [OrdersService] })
export class OrdersModule {}
