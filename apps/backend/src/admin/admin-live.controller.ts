import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type OverviewQueryDto,
  overviewQuerySchema,
} from './admin-stats.schemas.js';
import { AdminLiveService } from './admin-live.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminLiveController {
  constructor(private readonly service: AdminLiveService) {}

  @Get('live')
  @ApiOperation({
    summary:
      'Drivers on a route now: position, governorate, next stop and cargo',
  })
  live() {
    return this.service.live();
  }

  @Get('pickups')
  @ApiOperation({
    summary:
      'Pickups of a day or range (default today) with customer, QR, driver and category',
  })
  pickups(
    @Query(new ZodValidationPipe(overviewQuerySchema)) q: OverviewQueryDto,
  ) {
    return this.service.pickups(q);
  }
}
