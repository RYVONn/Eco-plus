import { z } from 'zod';
import { paginationSchema } from '../common/pagination.js';

export const listPaymentsSchema = paginationSchema.extend({
  status: z.enum(['due', 'paid', 'overdue']).optional(),
  supplierId: z.coerce.number().int().positive().optional(),
});

export const payPaymentSchema = z.object({
  method: z.enum(['cash', 'bank_transfer', 'cheque', 'other']),
  reference: z.string().trim().min(1).max(120).optional(),
});

export type ListPaymentsDto = z.infer<typeof listPaymentsSchema>;
export type PayPaymentDto = z.infer<typeof payPaymentSchema>;
