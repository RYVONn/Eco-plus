import type { SupplierShipmentStatus } from '../generated/prisma/enums.js';

/**
 * Allowed moves of a supplier shipment. Anything else is refused.
 * scheduled -> picked_up -> weighed_at_pickup -> delivered -> weighed_at_factory -> closed
 * scheduled, picked_up -> cancelled (before the pickup weight is signed)
 */
const ALLOWED: Record<SupplierShipmentStatus, SupplierShipmentStatus[]> = {
  scheduled: ['picked_up', 'cancelled'],
  picked_up: ['weighed_at_pickup', 'cancelled'],
  weighed_at_pickup: ['delivered'],
  delivered: ['weighed_at_factory'],
  weighed_at_factory: ['closed'],
  closed: [],
  cancelled: [],
};

/** Moves that follow a signed weigh slip: the slip upload makes them, a person cannot. */
export const SLIP_STATUSES: SupplierShipmentStatus[] = ['weighed_at_pickup', 'weighed_at_factory'];

export function canTransition(from: SupplierShipmentStatus, to: SupplierShipmentStatus): boolean {
  return ALLOWED[from].includes(to);
}

export function assertTransition(from: SupplierShipmentStatus, to: SupplierShipmentStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Supplier shipment cannot move from ${from} to ${to}`);
  }
}
