import { z } from 'zod';
import { paginationSchema } from '../common/pagination.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const driverShiftsSchema = paginationSchema.extend({
  from: isoDate.optional(),
  to: isoDate.optional(),
});
export const adminShiftsSchema = driverShiftsSchema.extend({
  driverId: z.coerce.number().int().positive().optional(),
});

export type DriverShiftsDto = z.infer<typeof driverShiftsSchema>;
export type AdminShiftsDto = z.infer<typeof adminShiftsSchema>;
