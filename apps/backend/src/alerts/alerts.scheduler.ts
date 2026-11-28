import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { AlertsService } from './alerts.service.js';

/** Runs the alert check on a timer. Off in tests unless ALERTS_SCHEDULER=true; a host that sleeps between requests uses GET /alerts/cron instead. */
@Injectable()
export class AlertsScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AlertsScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly alerts: AlertsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    const setting = this.config.get('ALERTS_SCHEDULER', { infer: true });
    const enabled = setting === undefined ? this.config.get('NODE_ENV', { infer: true }) !== 'test' : setting === 'true';
    if (!enabled) return;
    const minutes = this.config.get('ALERT_INTERVAL_MINUTES', { infer: true });
    this.timer = setInterval(() => {
      this.alerts.run().catch((e: unknown) => this.logger.error(`Alert check failed: ${e instanceof Error ? e.message : String(e)}`));
    }, minutes * 60_000);
    this.timer.unref();
    this.logger.log(`Alert check runs every ${minutes} minutes`);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
