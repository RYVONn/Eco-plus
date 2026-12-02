import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LABEL_CLASSES } from '../admin/dataset.js';
import type { Env } from '../config/env.js';

@ApiTags('scans')
@ApiBearerAuth()
@Controller('ai')
export class AiConfigController {
  constructor(private readonly config: ConfigService<Env, true>) {}

  @Get('config')
  @ApiOperation({ summary: 'What the app needs to run the on-device model: whether one is shipped, its version, the classes, and how sure it must be before its answer counts' })
  get() {
    const modelVersion = this.config.get('AI_MODEL_VERSION', { infer: true }) ?? null;
    return {
      enabled: modelVersion !== null,
      modelVersion,
      classes: LABEL_CLASSES,
      confidenceThreshold: this.config.get('AI_CONFIDENCE_THRESHOLD', { infer: true }),
      // Below the threshold, or with no model, the app asks the person to pick the material and the fill level.
      fallback: 'manual',
    };
  }
}
