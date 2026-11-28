import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { todayIn } from '../common/dates.js';
import type { Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AlertSettingsService } from './alert-settings.service.js';
import { type AlertRule, type Candidate, isLowStock, isOverCapacity, isRouteLate, isUnweighedTooLong, localHour, reconcile } from './alert-rules.js';

/** Only one instance runs the check at a time (several API copies may each have a timer). */
const LOCK_ID = 246_001;

export interface AlertRun {
  skipped: boolean;
  active: number;
  raised: number;
  resolved: number;
}

@Injectable()
export class AlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly notifications: NotificationsService,
    private readonly settings: AlertSettingsService,
  ) {}

  /**
   * Checks every rule, tells the admins about conditions that just became true and forgets the ones that ended.
   * The whole check is one transaction, and the queries inside it run one after another.
   */
  run(now: Date = new Date()): Promise<AlertRun> {
    return this.prisma.$transaction(
      async (tx) => {
        const [{ locked }] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(${LOCK_ID}) AS locked`;
        if (!locked) return { skipped: true, active: 0, raised: 0, resolved: 0 };

        const active = await this.collect(tx, now);
        const open = await tx.alertState.findMany({ where: { activeSince: { not: null } }, select: { rule: true, subjectKey: true } });
        const { raise, resolve } = reconcile(active, open);

        if (raise.length > 0) {
          const admins = await tx.user.findMany({ where: { role: 'admin', isActive: true }, select: { id: true } });
          for (const alert of raise) {
            await tx.alertState.upsert({
              where: { rule_subjectKey: { rule: alert.rule, subjectKey: alert.subjectKey } },
              create: { rule: alert.rule, subjectKey: alert.subjectKey, activeSince: now },
              update: { activeSince: now },
            });
            for (const admin of admins) await this.notifications.notify(admin.id, alert.title, alert.body, tx, alert.shipmentId);
          }
        }
        for (const gone of resolve) {
          await tx.alertState.updateMany({ where: { rule: gone.rule, subjectKey: gone.subjectKey }, data: { activeSince: null } });
        }
        return { skipped: false, active: active.length, raised: raise.length, resolved: resolve.length };
      },
      { timeout: 30_000 },
    );
  }

  private async collect(tx: Prisma.TransactionClient, now: Date): Promise<Candidate[]> {
    const out: Candidate[] = [];
    const setting = new Map((await this.settings.effective(tx)).map((s) => [s.rule, s]));
    const on = (rule: AlertRule) => setting.get(rule)!.enabled;
    const num = (rule: AlertRule) => setting.get(rule)!.threshold!;
    const limitPct = num('warehouse_capacity');
    const lowKg = num('low_stock');
    const unweighedHours = num('shipment_unweighed');
    const endHour = num('route_unfinished');
    const timeZone = this.config.get('APP_TIMEZONE', { infer: true });

    // 1. Warehouse above its capacity limit (stock that is in the building: in stock or reserved).
    const warehouses = await tx.warehouse.findMany({ select: { id: true, name: true, capacityKg: true } });
    const used = await tx.batch.groupBy({ by: ['warehouseId'], where: { status: { in: ['in_stock', 'reserved'] } }, _sum: { weightKg: true } });
    const usedBy = new Map(used.map((u) => [u.warehouseId, u._sum.weightKg?.toNumber() ?? 0]));
    for (const w of on('warehouse_capacity') ? warehouses : []) {
      const usedKg = usedBy.get(w.id) ?? 0;
      const capacityKg = w.capacityKg.toNumber();
      if (isOverCapacity(usedKg, capacityKg, limitPct)) {
        out.push({
          rule: 'warehouse_capacity',
          subjectKey: `warehouse:${w.id}`,
          title: 'Warehouse almost full',
          body: `${w.name} holds ${usedKg} of ${capacityKg} kg (${Math.round((usedKg / capacityKg) * 100)}%). The limit is ${limitPct}%.`,
        });
      }
    }

    // 2. A material with little free stock while an order for it still waits to be dispatched.
    const waiting = await tx.orderItem.groupBy({ by: ['materialTypeId'], where: { order: { status: { in: ['placed', 'confirmed'] } } }, _count: { _all: true } });
    const free = await tx.batch.groupBy({ by: ['materialTypeId'], where: { status: 'in_stock', materialTypeId: { in: waiting.map((w) => w.materialTypeId) } }, _sum: { weightKg: true } });
    const freeBy = new Map(free.map((f) => [f.materialTypeId, f._sum.weightKg?.toNumber() ?? 0]));
    const materials = await tx.materialType.findMany({ where: { id: { in: waiting.map((w) => w.materialTypeId) } }, select: { id: true, name: true } });
    const nameOf = new Map(materials.map((m) => [m.id, m.name]));
    for (const w of on('low_stock') ? waiting : []) {
      const freeKg = freeBy.get(w.materialTypeId) ?? 0;
      if (isLowStock(freeKg, lowKg)) {
        out.push({
          rule: 'low_stock',
          subjectKey: `material:${w.materialTypeId}`,
          title: 'Material nearly out of stock',
          body: `${nameOf.get(w.materialTypeId) ?? `Material ${w.materialTypeId}`}: ${freeKg} kg free in stock, ${w._count._all} order line(s) waiting to be dispatched.`,
        });
      }
    }

    // 3. Collected but not weighed for too long.
    const collected = await tx.shipment.findMany({ where: { status: 'collected' }, select: { id: true, updatedAt: true, stop: { select: { collectedAt: true } } } });
    for (const s of on('shipment_unweighed') ? collected : []) {
      if (isUnweighedTooLong(s.stop?.collectedAt ?? s.updatedAt, now, unweighedHours)) {
        out.push({
          rule: 'shipment_unweighed',
          subjectKey: `shipment:${s.id}`,
          title: 'Shipment not weighed',
          body: `Shipment #${s.id} was collected more than ${unweighedHours} hours ago and has not been weighed.`,
          shipmentId: s.id,
        });
      }
    }

    // 4. Route still open at the end of its day.
    const today = todayIn(timeZone, now);
    const hour = localHour(timeZone, now);
    const routes = await tx.route.findMany({ where: { status: { not: 'done' }, routeDate: { lte: new Date(`${today}T00:00:00.000Z`) } }, select: { id: true, routeDate: true } });
    for (const r of on('route_unfinished') ? routes : []) {
      const day = r.routeDate.toISOString().slice(0, 10);
      if (isRouteLate(day, today, hour, endHour)) {
        out.push({ rule: 'route_unfinished', subjectKey: `route:${r.id}`, title: 'Route not finished', body: `Route #${r.id} for ${day} is not finished.` });
      }
    }

    // 5. Invoice past its due date and not paid.
    const invoices = await tx.invoice.findMany({ where: { status: { in: ['issued', 'overdue'] }, dueAt: { lt: now } }, select: { id: true, number: true, total: true, dueAt: true } });
    for (const i of on('invoice_overdue') ? invoices : []) {
      out.push({
        rule: 'invoice_overdue',
        subjectKey: `invoice:${i.id}`,
        title: 'Invoice overdue',
        body: `Invoice ${i.number} (${i.total.toFixed(2)} EGP) was due on ${i.dueAt.toISOString().slice(0, 10)} and is not paid.`,
      });
    }
    return out;
  }
}
