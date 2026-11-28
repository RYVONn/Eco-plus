import { computeAccuracy, weekStart } from './ai-accuracy.js';

const at = (iso: string) => new Date(iso);

describe('weekStart', () => {
  it('gives the Monday of the week', () => {
    expect(weekStart(at('2026-11-25T10:00:00Z'), 'Africa/Cairo')).toBe('2026-11-23');
    expect(weekStart(at('2026-11-23T10:00:00Z'), 'Africa/Cairo')).toBe('2026-11-23');
    expect(weekStart(at('2026-11-29T10:00:00Z'), 'Africa/Cairo')).toBe('2026-11-23');
  });

  it('uses the local clock: Sunday 23:30 UTC is already Monday in Cairo', () => {
    expect(weekStart(at('2026-11-29T23:30:00Z'), 'Africa/Cairo')).toBe('2026-11-30');
  });
});

describe('computeAccuracy', () => {
  it('compares the AI estimate with the weighed kg and reports bias and error per week', () => {
    const [cardboard] = computeAccuracy(
      [
        { material: 'Cardboard', weighedAt: at('2026-11-24T10:00:00Z'), aiFillLevel: 0.5, actualKg: 4 },
        { material: 'Cardboard', weighedAt: at('2026-11-25T10:00:00Z'), aiFillLevel: 0.8, actualKg: 10 },
        { material: 'Cardboard', weighedAt: at('2026-12-01T10:00:00Z'), aiFillLevel: 1, actualKg: 10 },
      ],
      10,
      'Africa/Cairo',
    );
    expect(cardboard.samples).toBe(3);
    expect(cardboard.estimatedKg).toBe(23);
    expect(cardboard.actualKg).toBe(24);
    expect(cardboard.meanErrorKg).toBe(-0.333);
    expect(cardboard.meanAbsErrorKg).toBe(1);
    expect(cardboard.weeks.map((w) => w.weekStart)).toEqual(['2026-11-23', '2026-11-30']);
    expect(cardboard.weeks[0]).toMatchObject({ samples: 2, meanErrorKg: -0.5, meanAbsErrorKg: 1.5 });
    expect(cardboard.weeks[0].meanAbsPctError).toBe(22.5);
    expect(cardboard.weeks[1]).toMatchObject({ samples: 1, meanErrorKg: 0, meanAbsPctError: 0 });
  });

  it('keeps materials apart and sorted', () => {
    const result = computeAccuracy(
      [
        { material: 'Paper', weighedAt: at('2026-11-24T10:00:00Z'), aiFillLevel: 0.5, actualKg: 5 },
        { material: 'Glass', weighedAt: at('2026-11-24T10:00:00Z'), aiFillLevel: 0.5, actualKg: 6 },
      ],
      10,
      'Africa/Cairo',
    );
    expect(result.map((m) => m.material)).toEqual(['Glass', 'Paper']);
    expect(result[0].meanErrorKg).toBe(-1);
  });

  it('has no percentage when the weighed kg is zero, and no rows gives an empty report', () => {
    const [m] = computeAccuracy([{ material: 'Paper', weighedAt: at('2026-11-24T10:00:00Z'), aiFillLevel: 0.5, actualKg: 0 }], 10, 'Africa/Cairo');
    expect(m.meanAbsPctError).toBeNull();
    expect(computeAccuracy([], 10, 'Africa/Cairo')).toEqual([]);
  });
});
