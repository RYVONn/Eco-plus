import { Module } from '@nestjs/common';
import { PricesModule } from '../prices/prices.module.js';
import { SupplierPaymentsController } from './supplier-payments.controller.js';
import { SupplierPaymentsService } from './supplier-payments.service.js';

@Module({ imports: [PricesModule], controllers: [SupplierPaymentsController], providers: [SupplierPaymentsService], exports: [SupplierPaymentsService] })
export class SupplierPaymentsModule {}
