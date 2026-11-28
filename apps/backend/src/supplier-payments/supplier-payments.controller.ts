import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { type ListPaymentsDto, type PayPaymentDto, listPaymentsSchema, payPaymentSchema } from './supplier-payments.schemas.js';
import { SupplierPaymentsService } from './supplier-payments.service.js';

@ApiTags('supplier-payments')
@ApiBearerAuth()
@Roles('admin')
@Controller('supplier-payments')
export class SupplierPaymentsController {
  constructor(private readonly payments: SupplierPaymentsService) {}

  @Get()
  @ApiOperation({ summary: 'What we owe suppliers. status: due, paid or overdue (due and past its date)' })
  list(@Query(new ZodValidationPipe(listPaymentsSchema)) q: ListPaymentsDto) {
    return this.payments.list(q);
  }

  @Post(':id/pay')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark a supplier payment as paid. Once; a second call is a 409' })
  pay(@CurrentUser() admin: AuthUser, @Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(payPaymentSchema)) dto: PayPaymentDto) {
    return this.payments.pay(admin, id, dto);
  }
}
