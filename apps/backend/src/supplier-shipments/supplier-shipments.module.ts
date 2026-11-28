import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Env } from '../config/env.js';
import { SupplierPaymentsModule } from '../supplier-payments/supplier-payments.module.js';
import { InvoicesModule } from '../invoices/invoices.module.js';
import { PricesModule } from '../prices/prices.module.js';
import { UploadsModule } from '../uploads/uploads.module.js';
import { SupplierSaleService } from './supplier-sale.service.js';
import { SupplierShipmentsController } from './supplier-shipments.controller.js';
import { SupplierShipmentsService } from './supplier-shipments.service.js';
import { WeighSlipsController } from './weigh-slips.controller.js';
import { WeighSlipsService } from './weigh-slips.service.js';

@Module({
  imports: [
    UploadsModule,
    SupplierPaymentsModule,
    InvoicesModule,
    PricesModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        storage: memoryStorage(),
        limits: { fileSize: config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024, files: 1 },
      }),
    }),
  ],
  controllers: [SupplierShipmentsController, WeighSlipsController],
  providers: [SupplierShipmentsService, WeighSlipsService, SupplierSaleService],
  exports: [SupplierShipmentsService, WeighSlipsService],
})
export class SupplierShipmentsModule {}
