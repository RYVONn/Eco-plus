import { Body, Controller, Get, Param, ParseIntPipe, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { type LabelDto, type QueueQueryDto, labelSchema, queueQuerySchema } from './admin-ai-labels.schemas.js';
import { AdminAiLabelsService } from './admin-ai-labels.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/ai')
export class AdminAiLabelsController {
  constructor(private readonly labels: AdminAiLabelsService) {}

  @Get('labeling-queue')
  @ApiOperation({ summary: 'Photos to label (only users who agreed to training use). Blind by default: the AI and user guesses are hidden unless blind=false' })
  queue(@Query(new ZodValidationPipe(queueQuerySchema)) q: QueueQueryDto) {
    return this.labels.queue(q);
  }

  @Put('scans/:id/label')
  @ApiOperation({ summary: 'Set the human label (class, fill level, contamination). The train/val/test split is fixed on the first label' })
  setLabel(@CurrentUser() admin: AuthUser, @Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(labelSchema)) dto: LabelDto) {
    return this.labels.setLabel(admin.id, id, dto);
  }

  @Get('dataset')
  @ApiOperation({ summary: 'Dataset size per class and split, what is still missing against the targets, and how often the AI matched the human label' })
  dataset() {
    return this.labels.stats();
  }
}
