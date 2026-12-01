import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { type Pagination, paginationSchema } from '../common/pagination.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ReceiptsService } from './receipts.service.js';

@ApiTags('receipts')
@ApiBearerAuth()
@Roles('citizen', 'business', 'admin', 'employee')
@Controller('receipts')
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}

  @Get()
  @ApiOperation({ summary: 'My receipts, one per weighing (admin and employee: all). Read only' })
  list(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(paginationSchema)) q: Pagination) {
    return this.receipts.list(user, q);
  }

  @Get(':number')
  @ApiOperation({ summary: 'One receipt by its number, for example RC-000123. Scanning its QR gives the same number' })
  get(@CurrentUser() user: AuthUser, @Param('number') number: string) {
    return this.receipts.get(user, number);
  }
}
