import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type CreateExpenseDto,
  type RangeQueryDto,
  createExpenseSchema,
  rangeQuerySchema,
} from './expenses.schemas.js';
import { ExpensesService } from './expenses.service.js';

@ApiTags('finance')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Post('expenses')
  @HttpCode(201)
  @ApiOperation({
    summary:
      'Record an expense (electricity, fuel, rent...) with an optional receipt photo. Audited',
  })
  create(
    @CurrentUser() admin: AuthUser,
    @Body(new ZodValidationPipe(createExpenseSchema)) dto: CreateExpenseDto,
  ) {
    return this.expenses.create(admin, dto);
  }

  @Get('expenses')
  @ApiOperation({ summary: 'Expenses of a day or range (default today)' })
  list(@Query(new ZodValidationPipe(rangeQuerySchema)) q: RangeQueryDto) {
    return this.expenses.list(q);
  }

  @Get('finance')
  @ApiOperation({
    summary:
      'Income, costs by kind and rough profit for a day or range (default today)',
  })
  finance(@Query(new ZodValidationPipe(rangeQuerySchema)) q: RangeQueryDto) {
    return this.expenses.finance(q);
  }
}
