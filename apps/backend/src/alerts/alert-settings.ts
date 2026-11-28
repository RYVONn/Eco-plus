import type { AlertRule } from './alert-rules.js';

export interface RuleInfo {
  label: string;
  /** Null for a rule with no number to tune. */
  unit: string | null;
  min: number;
  max: number;
  integer: boolean;
}

export const RULE_INFO: Record<AlertRule, RuleInfo> = {
  warehouse_capacity: { label: 'Warehouse above this share of its capacity', unit: '%', min: 1, max: 100, integer: false },
  low_stock: { label: 'Free stock at or below this while an order waits', unit: 'kg', min: 0, max: 1_000_000, integer: false },
  shipment_unweighed: { label: 'Collected but not weighed for more than this', unit: 'hours', min: 1, max: 720, integer: false },
  route_unfinished: { label: 'Route still open after this hour of its day', unit: 'hour of day (0-23)', min: 0, max: 23, integer: true },
  invoice_overdue: { label: 'Invoice unpaid past its due date', unit: null, min: 0, max: 0, integer: false },
};

export const RULES = Object.keys(RULE_INFO) as AlertRule[];

export interface StoredSetting {
  rule: string;
  enabled: boolean;
  threshold: number | null;
}

export interface EffectiveSetting {
  rule: AlertRule;
  enabled: boolean;
  threshold: number | null;
  defaultThreshold: number | null;
  isDefault: boolean;
}

/** An admin's saved choice wins; a rule with no row, or no threshold, uses the default from the environment. */
export function resolveSettings(stored: StoredSetting[], defaults: Record<AlertRule, number | null>): EffectiveSetting[] {
  const byRule = new Map(stored.map((s) => [s.rule, s]));
  return RULES.map((rule) => {
    const row = byRule.get(rule);
    const threshold = row?.threshold ?? defaults[rule];
    return {
      rule,
      enabled: row?.enabled ?? true,
      threshold,
      defaultThreshold: defaults[rule],
      isDefault: (row?.enabled ?? true) && (row?.threshold ?? null) === null,
    };
  });
}

/** Returns a message when the number is not allowed for the rule. */
export function checkThreshold(rule: AlertRule, value: number): string | null {
  const info = RULE_INFO[rule];
  if (info.unit === null) return 'This rule has no number to change';
  if (info.integer && !Number.isInteger(value)) return 'Use a whole number';
  if (value < info.min || value > info.max) return `Use a number from ${info.min} to ${info.max} (${info.unit})`;
  return null;
}
