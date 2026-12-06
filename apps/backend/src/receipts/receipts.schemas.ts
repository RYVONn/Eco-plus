import { z } from 'zod';
import { paginationSchema } from '../common/pagination.js';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

const range = {
  from: day.optional(),
  to: day.optional(),
};

const ordered = (v: { from?: string; to?: string }) =>
  v.from === undefined || v.to === undefined || v.from <= v.to;
const orderedMessage = { message: 'from must not be after to', path: ['to'] };

export const receiptsQuerySchema = paginationSchema
  .extend({
    ...range,
    customerId: z.coerce.number().int().positive().optional(),
  })
  .refine(ordered, orderedMessage);
export type ReceiptsQuery = z.infer<typeof receiptsQuerySchema>;

export const statementQuerySchema = z
  .object({
    ...range,
    customerId: z.coerce.number().int().positive().optional(),
  })
  .refine(ordered, orderedMessage);
export type StatementQuery = z.infer<typeof statementQuerySchema>;
