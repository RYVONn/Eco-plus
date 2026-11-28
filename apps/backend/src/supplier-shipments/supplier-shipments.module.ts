import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Env } from '../config/env.js';
import { SupplierPaymentsModule } from '../supplier-payments/supplier-payments.module.js';
import { UploadsModule } from '../uploads/uploads.module.js';
import { SupplierShipmentsController } from './supplier-shipments.controller.js';
import { SupplierShipmentsService } from './supplier-shipments.service.js';
import { WeighSlipsController } from './weigh-slips.controller.js';
import { WeighSlipsService } from './weigh-slips.service.js';

@Module({
  imports: [
    UploadsModule,
    SupplierPaymentsModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        storage: memoryStorage(),
        limits: { fileSize: config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024, files: 1 },
      }),
    }),
  ],
  controllers: [SupplierShipmentsController, WeighSlipsController],
  providers: [SupplierShipmentsService, WeighSlipsService],
  exports: [SupplierShipmentsService, WeighSlipsService],
})
export class SupplierShipmentsModule {}
