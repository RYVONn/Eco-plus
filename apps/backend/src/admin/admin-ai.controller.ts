import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { type AiReportQueryDto, aiReportQuerySchema } from './admin-ai.schemas.js';
import { AdminAiService } from './admin-ai.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports')
export class AdminAiController {
  constructor(private readonly ai: AdminAiService) {}

  @Get('ai-accuracy')
  @ApiOperation({ summary: 'AI fill level against weighed kg, per material with a weekly trend. Only bags sized by the AI that were weighed and accepted' })
  accuracy(@Query(new ZodValidationPipe(aiReportQuerySchema)) q: AiReportQueryDto) {
    return this.ai.accuracy(q);
  }

  @Get('training-data.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="training-data.csv"')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Training data: photo URL, AI output and final truth. Only users who gave training consent. Each export is audit logged' })
  trainingData(@CurrentUser() admin: AuthUser, @Query(new ZodValidationPipe(aiReportQuerySchema)) q: AiReportQueryDto) {
    return this.ai.trainingCsv(admin.id, q);
  }
}
