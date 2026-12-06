import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type CreateTipDto,
  type SetTipActiveDto,
  createTipSchema,
  setTipActiveSchema,
} from './tips.schemas.js';
import { TipsService } from './tips.service.js';

@ApiTags('tips')
@ApiBearerAuth()
@Controller()
export class TipsController {
  constructor(private readonly tips: TipsService) {}

  @Roles('citizen', 'business')
  @Get('tips')
  @ApiOperation({ summary: 'Active tips for my role' })
  async mine(@CurrentUser() user: AuthUser) {
    return this.tips.forRole(
      user.role === 'business' ? 'business' : 'citizen',
      user.role === 'business' ? await this.tips.businessTypeOf(user.id) : null,
    );
  }

  @Roles('admin')
  @Post('admin/tips')
  @HttpCode(201)
  @ApiOperation({
    summary:
      'Publish a tip for citizens, cafes or both; optionally push it as a notification. Audited',
  })
  create(
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(createTipSchema)) dto: CreateTipDto,
  ) {
    return this.tips.create(admin, dto);
  }

  @Roles('admin')
  @Get('admin/tips')
  @ApiOperation({ summary: 'All tips, including hidden ones' })
  all() {
    return this.tips.listAll();
  }

  @Roles('admin')
  @Patch('admin/tips/:id')
  @ApiOperation({ summary: 'Show or hide a tip' })
  setActive(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(setTipActiveSchema)) dto: SetTipActiveDto,
  ) {
    return this.tips.setActive(id, dto.isActive);
  }
}
