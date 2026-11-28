import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type ChangeStatusDto,
  type CreateSupplierShipmentDto,
  type ListSupplierShipmentsDto,
  type SetPayableDto,
  changeStatusSchema,
  createSupplierShipmentSchema,
  listSupplierShipmentsSchema,
  setPayableSchema,
} from './supplier-shipments.schemas.js';
import { type SellDto, sellSchema } from './supplier-sale.schemas.js';
import { SupplierSaleService } from './supplier-sale.service.js';
import { SupplierShipmentsService } from './supplier-shipments.service.js';

@ApiTags('supplier-shipments')
@ApiBearerAuth()
@Controller('supplier-shipments')
export class SupplierShipmentsController {
  constructor(
    private readonly shipments: SupplierShipmentsService,
    private readonly sale: SupplierSaleService,
  ) {}

  @Roles('admin', 'employee')
  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Plan a pickup from a supplier under an active contract' })
  create(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(createSupplierShipmentSchema)) dto: CreateSupplierShipmentDto) {
    return this.shipments.create(user, dto);
  }

  @Roles('admin', 'employee', 'driver')
  @Get()
  @ApiOperation({ summary: 'Supplier shipments, newest first. Admin sees all; employee and driver see their own' })
  list(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(listSupplierShipmentsSchema)) q: ListSupplierShipmentsDto) {
    return this.shipments.list(user, q);
  }

  @Roles('admin', 'employee', 'driver')
  @Get(':id')
  @ApiOperation({ summary: 'One supplier shipment' })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.shipments.get(user, id);
  }

  @Roles('admin', 'employee', 'driver')
  @Patch(':id/status')
  @ApiOperation({ summary: 'Move a supplier shipment along its states. Weighed states are set by the weigh slips' })
  changeStatus(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(changeStatusSchema)) dto: ChangeStatusDto) {
    return this.shipments.changeStatus(user, id, dto);
  }

  @Roles('admin')
  @Patch(':id/payable')
  @ApiOperation({ summary: 'Decide the payable weight of a shipment flagged for being over tolerance (basis and reason; audited; once)' })
  setPayable(@CurrentUser() admin: AuthUser, @Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(setPayableSchema)) dto: SetPayableDto) {
    return this.shipments.setPayable(admin, id, dto);
  }

  @Roles('admin')
  @Post(':id/sell')
  @HttpCode(201)
  @ApiOperation({ summary: 'Sell the factory-weighed shipment to a factory: a delivered order with one line, and its invoice. Once per shipment' })
  sell(@CurrentUser() admin: AuthUser, @Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(sellSchema)) dto: SellDto) {
    return this.sale.sell(admin, id, dto);
  }
}
