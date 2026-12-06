import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { type Pagination, paginationSchema } from '../common/pagination.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { EmployeeShiftsService } from './employee-shifts.service.js';

@ApiTags('employee')
@ApiBearerAuth()
@Roles('employee')
@Controller('employee')
export class EmployeeController {
  constructor(private readonly shifts: EmployeeShiftsService) {}

  @Get('me')
  @ApiOperation({
    summary:
      'My profile: contact, position, warehouse, hire date and weighing numbers',
  })
  me(@CurrentUser() user: AuthUser) {
    return this.shifts.me(user.id);
  }

  @Post('shifts/start')
  @HttpCode(201)
  @ApiOperation({ summary: 'Open my shift. One open shift at a time' })
  start(@CurrentUser() user: AuthUser) {
    return this.shifts.start(user.id);
  }

  @Post('shifts/end')
  @HttpCode(200)
  @ApiOperation({ summary: 'Close my open shift' })
  end(@CurrentUser() user: AuthUser) {
    return this.shifts.end(user.id);
  }

  @Get('shifts')
  @ApiOperation({
    summary: 'My shift history with bags and kg weighed in each',
  })
  history(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(paginationSchema)) page: Pagination,
  ) {
    return this.shifts.history(user.id, page);
  }
}
