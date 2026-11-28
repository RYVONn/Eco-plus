import { Module } from '@nestjs/common';
import { SupplierShipmentsController } from './supplier-shipments.controller.js';
import { SupplierShipmentsService } from './supplier-shipments.service.js';

@Module({ controllers: [SupplierShipmentsController], providers: [SupplierShipmentsService], exports: [SupplierShipmentsService] })
export class SupplierShipmentsModule {}
