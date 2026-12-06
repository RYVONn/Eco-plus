import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type RangeQueryDto,
  rangeQuerySchema,
} from '../expenses/expenses.schemas.js';
import {
  type AdjustmentDto,
  type PaymentDto,
  type SetPayDto,
  adjustmentSchema,
  paymentSchema,
  setPaySchema,
} from './payroll.schemas.js';
import { PayrollService } from './payroll.service.js';

@ApiTags('payroll')
@ApiBearerAuth()
@Controller()
export class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @Roles('admin')
  @Get('admin/payroll')
  @ApiOperation({
    summary:
      'Drivers and employees: base, bonuses, deductions, due, paid and remaining for the days (default today)',
  })
  list(@Query(new ZodValidationPipe(rangeQuerySchema)) q: RangeQueryDto) {
    return this.payroll.calculate(null, q);
  }

  @Roles('admin')
  @Put('admin/pay/:userId')
  @ApiOperation({
    summary:
      'Set how someone is paid: monthly salary, per shift or per kg. Audited',
  })
  setPay(
    @CurrentUser() admin: AuthUser,
    @Param('userId', ParseIntPipe) userId: number,
    @Body(new ZodValidationPipe(setPaySchema)) dto: SetPayDto,
  ) {
    return this.payroll.setPay(admin, userId, dto);
  }

  @Roles('admin')
  @Post('admin/pay/:userId/adjustments')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Add a bonus or a deduction with a reason. Append-only, audited',
  })
  adjust(
    @CurrentUser() admin: AuthUser,
    @Param('userId', ParseIntPipe) userId: number,
    @Body(new ZodValidationPipe(adjustmentSchema)) dto: AdjustmentDto,
  ) {
    return this.payroll.adjust(admin, userId, dto);
  }

  @Roles('admin')
  @Post('admin/pay/:userId/payments')
  @HttpCode(201)
  @ApiOperation({
    summary:
      'Record a payment to a driver or employee for a period. Append-only, audited',
  })
  pay(
    @CurrentUser() admin: AuthUser,
    @Param('userId', ParseIntPipe) userId: number,
    @Body(new ZodValidationPipe(paymentSchema)) dto: PaymentDto,
  ) {
    return this.payroll.pay(admin, userId, dto);
  }

  @Roles('employee', 'driver')
  @Get('me/pay')
  @ApiOperation({
    summary:
      'My pay terms, this month so far, bonuses, deductions and payments',
  })
  mine(@CurrentUser() user: AuthUser) {
    return this.payroll.mine(user.id);
  }
}
