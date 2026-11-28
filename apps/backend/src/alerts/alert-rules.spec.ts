import { type Candidate, isLowStock, isOverCapacity, isRouteLate, isUnweighedTooLong, localHour, reconcile } from './alert-rules.js';

const candidate = (rule: Candidate['rule'], subjectKey: string): Candidate => ({ rule, subjectKey, title: 't', body: 'b' });

describe('reconcile', () => {
  it('raises a new condition once', () => {
    const { raise, resolve } = reconcile([candidate('route_unfinished', 'route:1')], []);
    expect(raise.map((c) => c.subjectKey)).toEqual(['route:1']);
    expect(resolve).toEqual([]);
  });

  it('does not raise a condition that is still true', () => {
    const { raise, resolve } = reconcile([candidate('route_unfinished', 'route:1')], [{ rule: 'route_unfinished', subjectKey: 'route:1' }]);
    expect(raise).toEqual([]);
    expect(resolve).toEqual([]);
  });

  it('resolves a condition that stopped, so it can fire again later', () => {
    const { raise, resolve } = reconcile([], [{ rule: 'invoice_overdue', subjectKey: 'invoice:4' }]);
    expect(raise).toEqual([]);
    expect(resolve).toEqual([{ rule: 'invoice_overdue', subjectKey: 'invoice:4' }]);
  });

  it('treats the same subject under another rule as a different alert', () => {
    const { raise } = reconcile([candidate('low_stock', 'material:1'), candidate('warehouse_capacity', 'material:1')], [{ rule: 'low_stock', subjectKey: 'material:1' }]);
    expect(raise.map((c) => c.rule)).toEqual(['warehouse_capacity']);
  });
});

describe('thresholds', () => {
  it('warehouse: above the limit alerts, exactly on it does not, no capacity never does', () => {
    expect(isOverCapacity(8001, 10000, 80)).toBe(true);
    expect(isOverCapacity(8000, 10000, 80)).toBe(false);
    expect(isOverCapacity(5, 0, 80)).toBe(false);
  });

  it('stock: at or below the limit alerts', () => {
    expect(isLowStock(100, 100)).toBe(true);
    expect(isLowStock(100.001, 100)).toBe(false);
  });

  it('unweighed: only after more than the allowed hours', () => {
    const now = new Date('2026-12-02T12:00:00Z');
    expect(isUnweighedTooLong(new Date('2026-12-01T11:59:59Z'), now, 24)).toBe(true);
    expect(isUnweighedTooLong(new Date('2026-12-01T12:00:00Z'), now, 24)).toBe(false);
  });

  it('route: late on any earlier day, and on its own day only from the end hour', () => {
    expect(isRouteLate('2026-12-01', '2026-12-02', 6, 20)).toBe(true);
    expect(isRouteLate('2026-12-02', '2026-12-02', 19, 20)).toBe(false);
    expect(isRouteLate('2026-12-02', '2026-12-02', 20, 20)).toBe(true);
    expect(isRouteLate('2026-12-03', '2026-12-02', 23, 20)).toBe(false);
  });

  it('reads the hour on the local clock', () => {
    expect(localHour('Africa/Cairo', new Date('2026-12-02T18:30:00Z'))).toBe(20);
    expect(localHour('Africa/Cairo', new Date('2026-12-02T22:30:00Z'))).toBe(0);
  });
});
