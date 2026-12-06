import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type OverviewQueryDto,
  type ReportQueryDto,
  type StatsQueryDto,
  overviewQuerySchema,
  reportQuerySchema,
  statsQuerySchema,
} from './admin-stats.schemas.js';
import { AdminStatsService } from './admin-stats.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminStatsController {
  constructor(private readonly service: AdminStatsService) {}

  @Get('stats')
  @ApiOperation({
    summary:
      'Daily shipments, kilograms weighed and rejection rate over the last N days',
  })
  stats(@Query(new ZodValidationPipe(statsQuerySchema)) q: StatsQueryDto) {
    return this.service.stats(q);
  }

  @Get('overview')
  @ApiOperation({
    summary:
      'A day or a date range (default today): shipments, customers, kg per material, drivers who worked, money in, rough profit',
  })
  overview(
    @Query(new ZodValidationPipe(overviewQuerySchema)) q: OverviewQueryDto,
  ) {
    return this.service.overview(q);
  }

  @Get('reports/monthly')
  @ApiOperation({
    summary:
      'Kilograms per material and accepted/rejected weighings per month, from the reporting views',
  })
  monthly(@Query(new ZodValidationPipe(reportQuerySchema)) q: ReportQueryDto) {
    return this.service.monthly(q);
  }

  @Get('points')
  @ApiOperation({ summary: 'Shipment locations and statuses for the map' })
  points() {
    return this.service.points();
  }

  @Get('impact')
  @ApiOperation({
    summary: 'Total kilograms recycled, by material, with a rough CO2 estimate',
  })
  impact() {
    return this.service.impact();
  }

  @Get('alerts')
  @ApiOperation({
    summary: 'Shipments that are not moving and other things to look at',
  })
  alerts() {
    return this.service.alerts();
  }
}
