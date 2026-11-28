import { createHash, timingSafeEqual } from 'node:crypto';
import { Body, Controller, Get, Headers, HttpCode, NotFoundException, Param, Post, Put, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import type { Env } from '../config/env.js';
import { AlertSettingsService, type UpdateAlertSettingDto, updateAlertSettingSchema } from './alert-settings.service.js';
import { AlertsService } from './alerts.service.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

@ApiTags('alerts')
@Controller()
export class AlertsController {
  constructor(
    private readonly alerts: AlertsService,
    private readonly settings: AlertSettingsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @ApiBearerAuth()
  @Roles('admin')
  @HttpCode(200)
  @Post('admin/alerts/run')
  @ApiOperation({ summary: 'Run the alert check now. Admins are notified once per event, never again while the condition stays true' })
  run() {
    return this.alerts.run();
  }

  @ApiBearerAuth()
  @Roles('admin')
  @Get('admin/alert-settings')
  @ApiOperation({ summary: 'Every alert rule with its on/off switch, the number in use and the default (from the environment) it falls back to' })
  listSettings() {
    return this.settings.list();
  }

  @ApiBearerAuth()
  @Roles('admin')
  @Put('admin/alert-settings/:rule')
  @ApiOperation({ summary: 'Turn a rule on or off and/or change its number. threshold null goes back to the default. Rules: warehouse_capacity, low_stock, shipment_unweighed, route_unfinished, invoice_overdue' })
  updateSetting(@CurrentUser() admin: AuthUser, @Param('rule') rule: string, @Body(new ZodValidationPipe(updateAlertSettingSchema)) body: UpdateAlertSettingDto) {
    return this.settings.update(admin.id, rule, body);
  }

  @Public()
  @Get('alerts/cron')
  @ApiOperation({ summary: 'For a scheduler (for example Vercel Cron): runs the alert check. Needs "Authorization: Bearer <CRON_SECRET>"; 404 when CRON_SECRET is not set' })
  cron(@Headers('authorization') authorization?: string) {
    const secret = this.config.get('CRON_SECRET', { infer: true });
    if (!secret) throw new NotFoundException();
    if (!authorization || !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) throw new UnauthorizedException();
    return this.alerts.run();
  }
}
