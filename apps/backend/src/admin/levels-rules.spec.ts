import { levelsProblem } from './levels-rules.js';

const seed = [
  { id: 1, minPoints: 0, multiplier: 1 },
  { id: 2, minPoints: 500, multiplier: 1.1 },
  { id: 3, minPoints: 2000, multiplier: 1.25 },
];

describe('levelsProblem', () => {
  it('accepts the seeded levels', () => expect(levelsProblem(seed)).toBeNull());

  it('rejects a multiplier below 1', () => {
    expect(levelsProblem([{ id: 1, minPoints: 0, multiplier: 0.9 }])).toMatch('below 1');
  });

  it('rejects equal or out-of-order thresholds', () => {
    expect(levelsProblem([seed[0]!, { ...seed[1]!, minPoints: 0 }])).toMatch('more points');
  });

  it('rejects a lowest level that does not start at 0', () => {
    expect(levelsProblem([{ id: 1, minPoints: 10, multiplier: 1 }])).toMatch('start at 0');
  });

  it('rejects a higher level with a lower multiplier', () => {
    expect(levelsProblem([seed[0]!, seed[1]!, { ...seed[2]!, multiplier: 1.05 }])).toMatch('lower multiplier');
  });
});
