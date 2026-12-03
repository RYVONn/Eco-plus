import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { type DriverLocationDto, type ListShipmentsDto, driverLocationSchema, listShipmentsSchema } from './shipments.schemas.js';
import { ShipmentsService } from './shipments.service.js';

@ApiTags('shipments')
@ApiBearerAuth()
@Controller()
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @Roles('citizen', 'business', 'admin', 'employee')
  @Get('shipments')
  @ApiOperation({ summary: 'My shipments (staff see all), optional status filter' })
  list(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(listShipmentsSchema)) query: ListShipmentsDto) {
    return this.shipments.list(user, query);
  }

  // Declared before ":id" so "by-qr" is not read as an id.
  @Roles('employee', 'admin', 'driver')
  @Get('shipments/by-qr/:code')
  @ApiOperation({ summary: 'Find a shipment from its QR code (employee or driver scan)' })
  byQr(@CurrentUser() user: AuthUser, @Param('code') code: string) {
    return this.shipments.getByQr(user, code);
  }

  @Roles('citizen', 'business', 'admin', 'employee')
  @Get('shipments/:id/tracking')
  @ApiOperation({ summary: 'Driver position and the pickup address while the shipment is on a route' })
  tracking(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.shipments.tracking(user, id);
  }

  @HttpCode(200)
  @Roles('driver')
  @Post('driver/location')
  @ApiOperation({ summary: 'The driver app reports where the driver is' })
  location(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(driverLocationSchema)) dto: DriverLocationDto) {
    return this.shipments.setDriverLocation(user, dto.lat, dto.lng);
  }

  @Roles('citizen', 'business', 'admin', 'employee', 'driver')
  @Get('shipments/:id')
  @ApiOperation({ summary: 'One shipment (owner, admin or employee)' })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.shipments.get(user, id);
  }

  @HttpCode(200)
  @Roles('employee', 'admin')
  @Post('shipments/:id/collect')
  @ApiOperation({ summary: 'Mark a shipment as collected (staff, until the driver app exists)' })
  collect(@Param('id', ParseIntPipe) id: number) {
    return this.shipments.markCollected(id);
  }
}
