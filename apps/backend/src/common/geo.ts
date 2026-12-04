import { z } from 'zod';

export const latSchema = z.number().min(-90).max(90);
export const lngSchema = z.number().min(-180).max(180);

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export interface Point {
  lat: number;
  lng: number;
}

/** Straight-line distance between two coordinates in metres (haversine). */
export function distanceMeters(a: Point, b: Point): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rough box around a point, used to pre-filter rows in SQL before the exact distance check. */
export function boundingBox(center: Point, radiusM: number) {
  const dLat = (radiusM / EARTH_RADIUS_M) * (180 / Math.PI);
  const dLng = dLat / Math.max(0.01, Math.cos(toRad(center.lat)));
  return { minLat: center.lat - dLat, maxLat: center.lat + dLat, minLng: center.lng - dLng, maxLng: center.lng + dLng };
}

/**
 * The item closest to `origin` whose position is known and within `maxM` metres, or undefined. Items without a
 * position are never chosen: a driver nobody has seen cannot be "nearest".
 */
export function nearestWithin<T>(items: T[], origin: Point, maxM: number, position: (item: T) => Point | null): T | undefined {
  let best: T | undefined;
  let bestM = Number.POSITIVE_INFINITY;
  for (const item of items) {
    const at = position(item);
    if (!at) continue;
    const m = distanceMeters(origin, at);
    if (m <= maxM && m < bestM) {
      best = item;
      bestM = m;
    }
  }
  return best;
}
