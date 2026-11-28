import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type CreatePriceDto,
  type CurrentPricesDto,
  type ListPricesDto,
  createPriceSchema,
  currentPricesSchema,
  listPricesSchema,
} from './prices.schemas.js';
import { PricesService } from './prices.service.js';

@ApiTags('prices')
@ApiBearerAuth()
@Roles('admin')
@Controller('material-prices')
export class PricesController {
  constructor(private readonly prices: PricesService) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Add a buy or sell price that applies from a date. History is never edited; written to the audit log' })
  create(@CurrentUser() admin: AuthUser, @Body(new ZodValidationPipe(createPriceSchema)) dto: CreatePriceDto) {
    return this.prices.create(admin, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Price history, newest first' })
  list(@Query(new ZodValidationPipe(listPricesSchema)) q: ListPricesDto) {
    return this.prices.list(q);
  }

  @Get('current')
  @ApiOperation({ summary: 'Buy and sell price of every active material at a date (default now)' })
  current(@Query(new ZodValidationPipe(currentPricesSchema)) q: CurrentPricesDto) {
    return this.prices.current(q);
  }
}
