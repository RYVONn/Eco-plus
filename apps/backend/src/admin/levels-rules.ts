export interface LevelRow {
  id: number;
  minPoints: number;
  multiplier: number;
}

/** Returns the first problem with a set of levels, or null when the set is valid. */
export function levelsProblem(levels: LevelRow[]): string | null {
  if (levels.some((l) => l.multiplier < 1)) return 'A multiplier cannot be below 1.';
  const sorted = [...levels].sort((a, b) => a.minPoints - b.minPoints);
  if (sorted[0] && sorted[0].minPoints !== 0) return 'The lowest level must start at 0 points.';
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.minPoints <= sorted[i - 1]!.minPoints) return 'Each level needs more points than the one below it.';
    if (sorted[i]!.multiplier < sorted[i - 1]!.multiplier) return 'A higher level cannot have a lower multiplier.';
  }
  return null;
}
