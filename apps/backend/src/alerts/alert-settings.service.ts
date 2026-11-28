import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AlertRule } from './alert-rules.js';
import { type EffectiveSetting, RULES, RULE_INFO, checkThreshold, resolveSettings } from './alert-settings.js';

export const updateAlertSettingSchema = z
  .object({ enabled: z.boolean(), threshold: z.number().nullable() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Send enabled, threshold or both');

export type UpdateAlertSettingDto = z.infer<typeof updateAlertSettingSchema>;

@Injectable()
export class AlertSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** The numbers an admin has not changed. */
  defaults(): Record<AlertRule, number | null> {
    return {
      warehouse_capacity: this.config.get('ALERT_WAREHOUSE_PCT', { infer: true }),
      low_stock: this.config.get('ALERT_LOW_STOCK_KG', { infer: true }),
      shipment_unweighed: this.config.get('ALERT_UNWEIGHED_HOURS', { infer: true }),
      route_unfinished: this.config.get('ALERT_ROUTE_END_HOUR', { infer: true }),
      invoice_overdue: null,
    };
  }

  /** What the alert check uses right now. Pass a transaction client to read inside it. */
  async effective(db: Pick<Prisma.TransactionClient, 'alertSetting'> = this.prisma): Promise<EffectiveSetting[]> {
    const rows = await db.alertSetting.findMany();
    return resolveSettings(rows.map((r) => ({ rule: r.rule, enabled: r.enabled, threshold: r.threshold?.toNumber() ?? null })), this.defaults());
  }

  async list() {
    const settings = await this.effective();
    return settings.map((s) => ({ ...s, label: RULE_INFO[s.rule].label, unit: RULE_INFO[s.rule].unit }));
  }

  /** `threshold: null` goes back to the default. */
  async update(adminId: number, rule: string, dto: UpdateAlertSettingDto) {
    if (!RULES.includes(rule as AlertRule)) throw new NotFoundException('Unknown alert rule.');
    if (typeof dto.threshold === 'number') {
      const problem = checkThreshold(rule as AlertRule, dto.threshold);
      if (problem) throw new UnprocessableEntityException({ code: 'validation_failed', message: 'The request is not valid.', details: [{ field: 'threshold', message: problem }] });
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.alertSetting.upsert({
        where: { rule },
        create: { rule, enabled: dto.enabled ?? true, threshold: dto.threshold ?? null },
        update: { ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}), ...(dto.threshold !== undefined ? { threshold: dto.threshold } : {}) },
      });
      await tx.auditLog.create({ data: { actorId: adminId, action: 'alert_setting_changed', details: { rule, ...dto } } });
    });
    return (await this.list()).find((s) => s.rule === rule)!;
  }
}
