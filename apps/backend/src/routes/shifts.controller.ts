import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type AdminShiftsDto,
  type DriverShiftsDto,
  adminShiftsSchema,
  driverShiftsSchema,
} from './shifts.schemas.js';
import { ShiftsService } from './shifts.service.js';

@ApiTags('driver')
@ApiBearerAuth()
@Controller()
export class ShiftsController {
  constructor(private readonly shifts: ShiftsService) {}

  @Roles('driver')
  @Get('driver/shifts')
  @ApiOperation({
    summary:
      'My shift history, newest first: start and end time, vehicle, each stop with the customer, what was collected and weighed',
  })
  mine(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(driverShiftsSchema)) query: DriverShiftsDto,
  ) {
    return this.shifts.mine(user.id, query);
  }

  @Roles('admin')
  @Get('admin/shifts')
  @ApiOperation({
    summary:
      'Shift history of all drivers, newest first, filter by driver and dates (admin)',
  })
  all(@Query(new ZodValidationPipe(adminShiftsSchema)) query: AdminShiftsDto) {
    return this.shifts.all(query);
  }
}
