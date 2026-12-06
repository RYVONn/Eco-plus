import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type AdjustPointsDto,
  type CreateStaffDto,
  type ListUsersDto,
  type UpdateLevelDto,
  type UpdateUserDto,
  adjustPointsSchema,
  createStaffSchema,
  listUsersSchema,
  updateLevelSchema,
  updateUserSchema,
} from './admin-users.schemas.js';
import { AdminUsersService } from './admin-users.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminUsersController {
  constructor(private readonly service: AdminUsersService) {}

  @Get('users')
  @ApiOperation({ summary: 'Users, search by name, phone or email, filter by role and state' })
  users(@Query(new ZodValidationPipe(listUsersSchema)) q: ListUsersDto) {
    return this.service.listUsers(q);
  }

  @Post('users')
  @ApiOperation({ summary: 'Create an employee or admin login. Audited' })
  createStaff(@CurrentUser() admin: AuthUser, @Body(new ZodValidationPipe(createStaffSchema)) dto: CreateStaffDto) {
    return this.service.createStaff(admin, dto);
  }

  @Patch('users/:id')
  @ApiOperation({ summary: 'Disable or enable a user, or switch an employee and an admin. Revokes tokens when disabling. Audited' })
  updateUser(@CurrentUser() admin: AuthUser, @Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(updateUserSchema)) dto: UpdateUserDto) {
    return this.service.updateUser(admin, id, dto);
  }

  @Post('users/:id/points')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add or take points with a reason. Audited' })
  adjustPoints(@CurrentUser() admin: AuthUser, @Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(adjustPointsSchema)) dto: AdjustPointsDto) {
    return this.service.adjustPoints(admin, id, dto);
  }

  @Get('levels')
  @ApiOperation({ summary: 'Levels, lowest first' })
  levels() {
    return this.service.levels();
  }

  @Patch('levels/:id')
  @ApiOperation({ summary: 'Change a level. Applies to future points only. Audited' })
  updateLevel(@CurrentUser() admin: AuthUser, @Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(updateLevelSchema)) dto: UpdateLevelDto) {
    return this.service.updateLevel(admin, id, dto);
  }
}
