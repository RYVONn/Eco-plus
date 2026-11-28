import { checkTolerance } from './tolerance.js';

describe('checkTolerance', () => {
  it('5000 kg picked up, 4950 kg at the factory, 2% allowed: within', () => {
    const r = checkTolerance(5000, 4950, 2);
    expect(r.diffKg.toString()).toBe('-50');
    expect(r.diffPct.toString()).toBe('-1');
    expect(r.withinTolerance).toBe(true);
  });

  it('exactly on the limit counts as within, on both sides', () => {
    expect(checkTolerance(5000, 4900, 2).withinTolerance).toBe(true);
    expect(checkTolerance(5000, 5100, 2).withinTolerance).toBe(true);
  });

  it('one gram past the limit is over', () => {
    expect(checkTolerance(5000, 4899.999, 2).withinTolerance).toBe(false);
    expect(checkTolerance(5000, 5100.001, 2).withinTolerance).toBe(false);
  });

  it('the limit is tested on exact numbers, not on the rounded percentage', () => {
    // 2.0004 % rounds to 2.000 but is over a 2 % limit.
    const r = checkTolerance(100000, 97999.6, 2);
    expect(r.diffPct.toString()).toBe('-2');
    expect(r.withinTolerance).toBe(false);
  });

  it('a zero tolerance accepts only an equal weight', () => {
    expect(checkTolerance(1000, 1000, 0).withinTolerance).toBe(true);
    expect(checkTolerance(1000, 999.999, 0).withinTolerance).toBe(false);
  });

  it('rejects a zero or negative pickup weight', () => {
    expect(() => checkTolerance(0, 10, 2)).toThrow(RangeError);
    expect(() => checkTolerance(-5, 10, 2)).toThrow(RangeError);
  });

  it('rejects a negative factory weight or tolerance', () => {
    expect(() => checkTolerance(100, -1, 2)).toThrow(RangeError);
    expect(() => checkTolerance(100, 100, -1)).toThrow(RangeError);
  });

  it('a heavier delivery gets a positive difference', () => {
    const r = checkTolerance(4000, 4200, 2);
    expect(r.diffKg.toString()).toBe('200');
    expect(r.diffPct.toString()).toBe('5');
    expect(r.withinTolerance).toBe(false);
  });

  it('works with the decimal strings the database returns', () => {
    expect(checkTolerance('5000.000', '4950.000', '2.00').withinTolerance).toBe(true);
  });
});
