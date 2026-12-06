import { Controller, Get, Header, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ExpensesService } from '../expenses/expenses.service.js';
import { buildReportPdf } from './admin-report-pdf.js';
import {
  type OverviewQueryDto,
  overviewQuerySchema,
} from './admin-stats.schemas.js';
import { AdminStatsService } from './admin-stats.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/reports')
export class AdminReportPdfController {
  constructor(
    private readonly stats: AdminStatsService,
    private readonly expenses: ExpensesService,
  ) {}

  @Get('pdf')
  @Header('Content-Type', 'application/pdf')
  @Header('Content-Disposition', 'attachment; filename="ecoplus-report.pdf"')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({
    summary:
      'The operations and money report for a range of Cairo days as a PDF',
  })
  async report(
    @Query(new ZodValidationPipe(overviewQuerySchema)) q: OverviewQueryDto,
  ) {
    const [overview, finance] = await Promise.all([
      this.stats.overview(q),
      this.expenses.finance(q),
    ]);
    const generatedOn = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
    }).format(new Date());
    return new StreamableFile(
      buildReportPdf({
        from: overview.from,
        to: overview.to,
        generatedOn,
        overview,
        finance,
      }),
    );
  }
}
