import { checkThreshold, resolveSettings } from './alert-settings.js';

const defaults = { warehouse_capacity: 80, low_stock: 100, shipment_unweighed: 24, route_unfinished: 20, invoice_overdue: null };

describe('resolveSettings', () => {
  it('uses the defaults when nothing was saved', () => {
    const all = resolveSettings([], defaults);
    expect(all).toHaveLength(5);
    expect(all.find((s) => s.rule === 'warehouse_capacity')).toEqual({ rule: 'warehouse_capacity', enabled: true, threshold: 80, defaultThreshold: 80, isDefault: true });
    expect(all.every((s) => s.enabled && s.isDefault)).toBe(true);
  });

  it('lets a saved number and a saved off switch win', () => {
    const all = resolveSettings([{ rule: 'low_stock', enabled: true, threshold: 250 }, { rule: 'invoice_overdue', enabled: false, threshold: null }], defaults);
    expect(all.find((s) => s.rule === 'low_stock')).toMatchObject({ threshold: 250, defaultThreshold: 100, isDefault: false });
    expect(all.find((s) => s.rule === 'invoice_overdue')).toMatchObject({ enabled: false, threshold: null, isDefault: false });
  });

  it('keeps the default number when only the switch was changed', () => {
    expect(resolveSettings([{ rule: 'route_unfinished', enabled: false, threshold: null }], defaults).find((s) => s.rule === 'route_unfinished')).toMatchObject({ enabled: false, threshold: 20 });
  });
});

describe('checkThreshold', () => {
  it('accepts values in range and refuses the rest', () => {
    expect(checkThreshold('warehouse_capacity', 85.5)).toBeNull();
    expect(checkThreshold('warehouse_capacity', 0)).toMatch(/1 to 100/);
    expect(checkThreshold('warehouse_capacity', 101)).toMatch(/1 to 100/);
    expect(checkThreshold('low_stock', 0)).toBeNull();
    expect(checkThreshold('route_unfinished', 20.5)).toMatch(/whole/);
    expect(checkThreshold('route_unfinished', 24)).toMatch(/0 to 23/);
    expect(checkThreshold('invoice_overdue', 5)).toMatch(/no number/);
  });
});
