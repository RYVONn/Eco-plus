import { createHash, timingSafeEqual } from 'node:crypto';
import { Controller, Get, Headers, HttpCode, NotFoundException, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import type { Env } from '../config/env.js';
import { AlertsService } from './alerts.service.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

@ApiTags('alerts')
@Controller()
export class AlertsController {
  constructor(
    private readonly alerts: AlertsService,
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
