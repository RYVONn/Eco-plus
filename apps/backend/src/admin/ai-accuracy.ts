import { todayIn } from '../common/dates.js';

export interface AccuracyRow {
  material: string;
  weighedAt: Date;
  aiFillLevel: number;
  actualKg: number;
}

export interface WeekStat {
  weekStart: string;
  samples: number;
  estimatedKg: number;
  actualKg: number;
  meanErrorKg: number;
  meanAbsErrorKg: number;
  meanAbsPctError: number | null;
}

export interface MaterialAccuracy extends Omit<WeekStat, 'weekStart'> {
  material: string;
  weeks: WeekStat[];
}

const round = (n: number, digits = 3) => Number(n.toFixed(digits));

/** The Monday (YYYY-MM-DD) of the week the moment falls in, by the clock in `timeZone`. */
export function weekStart(at: Date, timeZone: string): string {
  const day = new Date(`${todayIn(timeZone, at)}T00:00:00.000Z`);
  const sinceMonday = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - sinceMonday * 86_400_000).toISOString().slice(0, 10);
}

function summarise(rows: { estimated: number; actual: number }[]): Omit<WeekStat, 'weekStart'> {
  const n = rows.length;
  const errors = rows.map((r) => r.estimated - r.actual);
  const pct = rows.filter((r) => r.actual > 0).map((r) => (Math.abs(r.estimated - r.actual) / r.actual) * 100);
  return {
    samples: n,
    estimatedKg: round(rows.reduce((a, r) => a + r.estimated, 0)),
    actualKg: round(rows.reduce((a, r) => a + r.actual, 0)),
    meanErrorKg: round(errors.reduce((a, e) => a + e, 0) / n),
    meanAbsErrorKg: round(errors.reduce((a, e) => a + Math.abs(e), 0) / n),
    meanAbsPctError: pct.length ? round(pct.reduce((a, p) => a + p, 0) / pct.length, 1) : null,
  };
}

/**
 * Compares what the AI thought a bag held (fill level x the kg a full bag holds) with what the scale said.
 * A positive error means the AI guessed too high. Weeks run Monday to Sunday.
 */
export function computeAccuracy(rows: AccuracyRow[], bagCapacityKg: number, timeZone: string): MaterialAccuracy[] {
  const byMaterial = new Map<string, { estimated: number; actual: number; week: string }[]>();
  for (const r of rows) {
    const list = byMaterial.get(r.material) ?? [];
    list.push({ estimated: r.aiFillLevel * bagCapacityKg, actual: r.actualKg, week: weekStart(r.weighedAt, timeZone) });
    byMaterial.set(r.material, list);
  }
  return [...byMaterial.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([material, list]) => {
      const weeks = new Map<string, typeof list>();
      for (const item of list) weeks.set(item.week, [...(weeks.get(item.week) ?? []), item]);
      return {
        material,
        ...summarise(list),
        weeks: [...weeks.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, items]) => ({ weekStart: week, ...summarise(items) })),
      };
    });
}
