export type AlertRule = 'warehouse_capacity' | 'low_stock' | 'shipment_unweighed' | 'route_unfinished' | 'invoice_overdue';

export interface Candidate {
  rule: AlertRule;
  /** Identifies the thing the alert is about, e.g. "warehouse:3". One alert per rule and subject. */
  subjectKey: string;
  title: string;
  body: string;
  shipmentId?: number;
}

export interface OpenAlert {
  rule: string;
  subjectKey: string;
}

const keyOf = (a: OpenAlert) => `${a.rule}|${a.subjectKey}`;

/**
 * What to do after a check: tell admins about conditions that just became true, and forget the ones that stopped being
 * true so they can fire again if they come back. A condition that stays true is left alone, so nobody is told twice.
 */
export function reconcile(active: Candidate[], open: OpenAlert[]): { raise: Candidate[]; resolve: OpenAlert[] } {
  const openKeys = new Set(open.map(keyOf));
  const activeKeys = new Set(active.map(keyOf));
  return {
    raise: active.filter((c) => !openKeys.has(keyOf(c))),
    resolve: open.filter((o) => !activeKeys.has(keyOf(o))),
  };
}

/** Strictly above the limit; a warehouse with no capacity set never alerts. */
export function isOverCapacity(usedKg: number, capacityKg: number, limitPct: number): boolean {
  return capacityKg > 0 && (usedKg / capacityKg) * 100 > limitPct;
}

/** At or below the limit. */
export function isLowStock(freeKg: number, limitKg: number): boolean {
  return freeKg <= limitKg;
}

/** Waiting longer than `hours`; exactly on the limit is not yet too long. */
export function isUnweighedTooLong(collectedAt: Date, now: Date, hours: number): boolean {
  return now.getTime() - collectedAt.getTime() > hours * 3_600_000;
}

/** A route is late on any day before today, and on its own day once the clock reaches `endHour`. Dates are YYYY-MM-DD. */
export function isRouteLate(routeDate: string, today: string, hour: number, endHour: number): boolean {
  return routeDate < today || (routeDate === today && hour >= endHour);
}

/** The hour (0-23) on the clock in `timeZone`. */
export function localHour(timeZone: string, now: Date): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now));
}
