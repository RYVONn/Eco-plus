import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { type ProfitQueryDto, profitQuerySchema } from './admin-profit.schemas.js';
import { AdminProfitService } from './admin-profit.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports')
export class AdminProfitController {
  constructor(private readonly profit: AdminProfitService) {}

  @Get('profit')
  @ApiOperation({ summary: 'Profit per supplier shipment: invoice total minus supplier cost minus transport. Unsold or uncosted shipments are listed as incomplete' })
  report(@Query(new ZodValidationPipe(profitQuerySchema)) q: ProfitQueryDto) {
    return this.profit.report(q);
  }

  @Get('profit.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="profit-report.csv"')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'The same report as a CSV file' })
  csv(@Query(new ZodValidationPipe(profitQuerySchema)) q: ProfitQueryDto) {
    return this.profit.csv(q);
  }
}
