import { Module } from '@nestjs/common';
import { AiConfigController } from './ai-config.controller.js';
import { ScansController } from './scans.controller.js';
import { ScansService } from './scans.service.js';

@Module({
  controllers: [ScansController, AiConfigController],
  providers: [ScansService],
  exports: [ScansService],
})
export class ScansModule {}
