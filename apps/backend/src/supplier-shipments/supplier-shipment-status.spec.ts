import type { SupplierShipmentStatus } from '../generated/prisma/enums.js';
import { assertTransition, canTransition } from './supplier-shipment-status.js';

const ALL: SupplierShipmentStatus[] = ['scheduled', 'picked_up', 'weighed_at_pickup', 'delivered', 'weighed_at_factory', 'closed', 'cancelled'];

describe('supplier shipment status machine', () => {
  const allowed: [SupplierShipmentStatus, SupplierShipmentStatus][] = [
    ['scheduled', 'picked_up'],
    ['scheduled', 'cancelled'],
    ['picked_up', 'weighed_at_pickup'],
    ['picked_up', 'cancelled'],
    ['weighed_at_pickup', 'delivered'],
    ['delivered', 'weighed_at_factory'],
    ['weighed_at_factory', 'closed'],
  ];

  it.each(allowed)('allows %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it('refuses every other move, including staying in place and going back', () => {
    for (const from of ALL) {
      for (const to of ALL) {
        const isAllowed = allowed.some(([a, b]) => a === from && b === to);
        if (!isAllowed) expect(canTransition(from, to), `${from} -> ${to}`).toBe(false);
      }
    }
  });

  it('closed and cancelled are final', () => {
    expect(ALL.some((to) => canTransition('closed', to) || canTransition('cancelled', to))).toBe(false);
  });

  it('assertTransition throws on a refused move', () => {
    expect(() => assertTransition('scheduled', 'delivered')).toThrow('cannot move from scheduled to delivered');
    expect(() => assertTransition('scheduled', 'picked_up')).not.toThrow();
  });
});
