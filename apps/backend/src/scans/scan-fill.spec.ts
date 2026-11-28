import { effectiveFillLevel } from './scan-fill.js';

describe('effectiveFillLevel', () => {
  it('uses the AI number when the model is sure enough', () => {
    expect(effectiveFillLevel({ source: 'ai', aiFillLevel: 0.7, confidence: 0.9, manualFillLevel: 0.2 }, 0.8)).toBe(0.7);
  });

  it('counts confidence exactly at the threshold as sure', () => {
    expect(effectiveFillLevel({ source: 'ai', aiFillLevel: 0.7, confidence: 0.8 }, 0.8)).toBe(0.7);
  });

  it('falls back to the user number when the model is unsure', () => {
    expect(effectiveFillLevel({ source: 'ai', aiFillLevel: 0.7, confidence: 0.79, manualFillLevel: 0.5 }, 0.8)).toBe(0.5);
  });

  it('returns null when the model is unsure and the user said nothing', () => {
    expect(effectiveFillLevel({ source: 'ai', aiFillLevel: 0.7, confidence: 0.1 }, 0.8)).toBeNull();
  });

  it('ignores the AI fields on a manual scan', () => {
    expect(effectiveFillLevel({ source: 'manual', aiFillLevel: 0.7, confidence: 1, manualFillLevel: 0.4 }, 0.8)).toBe(0.4);
    expect(effectiveFillLevel({ source: 'manual' }, 0.8)).toBeNull();
  });

  it('needs a confidence to trust the AI number', () => {
    expect(effectiveFillLevel({ source: 'ai', aiFillLevel: 0.7 }, 0.8)).toBeNull();
  });
});
