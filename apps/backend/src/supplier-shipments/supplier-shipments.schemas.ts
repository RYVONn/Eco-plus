import { z } from 'zod';
import { paginationSchema } from '../common/pagination.js';
import { weight } from './weigh-slips.schemas.js';

const status = z.enum(['scheduled', 'picked_up', 'weighed_at_pickup', 'delivered', 'weighed_at_factory', 'closed', 'cancelled']);
const cost = z.number().nonnegative().max(100_000_000);

export const createSupplierShipmentSchema = z.object({
  contractId: z.number().int().positive(),
  plannedDate: z.coerce.date(),
  factoryId: z.number().int().positive().optional(),
  warehouseId: z.number().int().positive().optional(),
  driverId: z.number().int().positive().optional(),
  vehicleId: z.number().int().positive().optional(),
  transportCost: cost.optional(),
});

export const changeStatusSchema = z.object({ status, transportCost: cost.optional() });

export const setPayableSchema = z
  .object({
    basis: z.enum(['pickup', 'factory', 'manual']),
    payableKg: weight.optional(),
    reason: z.string().trim().min(3).max(500),
  })
  .superRefine((v, ctx) => {
    if (v.basis === 'manual' && !v.payableKg) ctx.addIssue({ code: 'custom', path: ['payableKg'], message: 'payableKg is required when basis is manual' });
    if (v.basis !== 'manual' && v.payableKg) ctx.addIssue({ code: 'custom', path: ['payableKg'], message: 'payableKg is only for basis manual' });
  });

export const listSupplierShipmentsSchema = paginationSchema.extend({
  status: status.optional(),
  contractId: z.coerce.number().int().positive().optional(),
});

export type CreateSupplierShipmentDto = z.infer<typeof createSupplierShipmentSchema>;
export type SetPayableDto = z.infer<typeof setPayableSchema>;
export type ChangeStatusDto = z.infer<typeof changeStatusSchema>;
export type ListSupplierShipmentsDto = z.infer<typeof listSupplierShipmentsSchema>;
