import { governorateOf } from './governorate.js';

describe('governorateOf', () => {
  it('names the nearest governorate', () => {
    expect(governorateOf(30.59, 32.27)).toBe('الإسماعيلية');
    expect(governorateOf(31.2, 29.92)).toBe('الإسكندرية');
    expect(governorateOf(24.09, 32.9)).toBe('أسوان');
  });
});
