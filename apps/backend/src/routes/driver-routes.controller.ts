import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { Throttle } from '../common/rate-limit.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { DriverRoutesService } from './driver-routes.service.js';
import { RoutesService } from './routes.service.js';
import { type CollectStopDto, type DriverRoutesDto, type StopProofDto, collectStopSchema, driverRoutesSchema, stopProofSchema } from './routes.schemas.js';

@ApiTags('driver')
@ApiBearerAuth()
@Roles('driver')
@Controller('driver')
export class DriverRoutesController {
  constructor(
    private readonly driverRoutes: DriverRoutesService,
    private readonly routes: RoutesService,
  ) {}

  @Get('routes')
  @ApiOperation({ summary: "My routes for a day (today by default) with ordered stops" })
  mine(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(driverRoutesSchema)) query: DriverRoutesDto) {
    return this.driverRoutes.mine(user.id, query.date);
  }

  @Get('offers')
  @ApiOperation({ summary: 'Pickups waiting for a driver near my last position, nearest first. Nothing about the customer until I accept' })
  offers(@CurrentUser() user: AuthUser) {
    return this.routes.offersFor(user.id);
  }

  @HttpCode(200)
  @Post('offers/:shipmentId/accept')
  @ApiOperation({ summary: 'Take a waiting pickup. The first driver to accept gets it; the customer is told who is coming' })
  accept(@CurrentUser() user: AuthUser, @Param('shipmentId', ParseIntPipe) shipmentId: number) {
    return this.routes.acceptOffer(user.id, shipmentId);
  }

  @Get('to-weigh')
  @ApiOperation({ summary: 'Bags I collected that are not weighed yet, so I can weigh them later' })
  toWeigh(@CurrentUser() user: AuthUser) {
    return this.driverRoutes.toWeigh(user.id);
  }

  @HttpCode(200)
  @Post('routes/:id/start')
  @ApiOperation({ summary: 'Start my route (only on its own day, one at a time)' })
  start(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.driverRoutes.start(user.id, id);
  }

  @HttpCode(200)
  @Post('routes/:id/finish')
  @ApiOperation({ summary: 'End my shift: uncollected stops go back to waiting for a new pickup time' })
  finish(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.driverRoutes.finish(user.id, id);
  }

  // 6 digits can be guessed, so wrong codes are limited to 10 tries a minute per IP on top of the route checks.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('stops/:shipmentId/collect')
  @ApiOperation({ summary: 'Mark a stop as collected by typing the customer\'s 6 digit handover code' })
  collect(
    @CurrentUser() user: AuthUser,
    @Param('shipmentId', ParseIntPipe) shipmentId: number,
    @Body(new ZodValidationPipe(collectStopSchema)) dto: CollectStopDto,
  ) {
    return this.driverRoutes.collect(user.id, shipmentId, dto.handoverCode);
  }

  @HttpCode(200)
  @Post('stops/:shipmentId/proof')
  @ApiOperation({ summary: 'Attach the photo of a collected bag to its stop' })
  proof(
    @CurrentUser() user: AuthUser,
    @Param('shipmentId', ParseIntPipe) shipmentId: number,
    @Body(new ZodValidationPipe(stopProofSchema)) dto: StopProofDto,
  ) {
    return this.driverRoutes.addProof(user.id, shipmentId, dto.imageUrl);
  }
}
