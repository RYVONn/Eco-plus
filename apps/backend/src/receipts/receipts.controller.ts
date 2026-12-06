import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type ReceiptsQuery,
  receiptsQuerySchema,
  type StatementQuery,
  statementQuerySchema,
} from './receipts.schemas.js';
import { ReceiptsService } from './receipts.service.js';

@ApiTags('receipts')
@ApiBearerAuth()
@Roles('citizen', 'business', 'admin', 'employee')
@Controller('receipts')
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}

  @Get()
  @ApiOperation({
    summary:
      'My receipts, one per weighing (admin and employee: all, optionally one customer). Filter by Cairo days with from and to. Read only',
  })
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(receiptsQuerySchema)) q: ReceiptsQuery,
  ) {
    return this.receipts.list(user, q);
  }

  @Get('statement')
  @ApiOperation({
    summary:
      'One statement with a QR for a customer over a range of days: all receipts, the payments made and what is still owed. Admin and employee pass customerId',
  })
  statement(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(statementQuerySchema)) q: StatementQuery,
  ) {
    return this.receipts.statement(user, q);
  }

  @Get(':number')
  @ApiOperation({
    summary:
      'One receipt by its number, for example RC-000123. Scanning its QR gives the same number',
  })
  get(@CurrentUser() user: AuthUser, @Param('number') number: string) {
    return this.receipts.get(user, number);
  }
}
