import { Module } from '@nestjs/common';
import { SupplierContractsController } from './supplier-contracts.controller.js';
import { SupplierContractsService } from './supplier-contracts.service.js';

@Module({ controllers: [SupplierContractsController], providers: [SupplierContractsService], exports: [SupplierContractsService] })
export class SupplierContractsModule {}
