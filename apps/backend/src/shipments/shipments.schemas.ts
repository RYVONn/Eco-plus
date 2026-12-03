import { z } from 'zod';
import { paginationSchema } from '../common/pagination.js';

export const listShipmentsSchema = paginationSchema.extend({
  status: z.enum(['created', 'assigned', 'collected', 'weighed', 'rejected', 'cancelled']).optional(),
});

export type ListShipmentsDto = z.infer<typeof listShipmentsSchema>;

export const driverLocationSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).strict();
export type DriverLocationDto = z.infer<typeof driverLocationSchema>;
