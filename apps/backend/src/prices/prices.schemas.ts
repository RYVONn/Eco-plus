import { z } from 'zod';
import { paginationSchema } from '../common/pagination.js';

const kind = z.enum(['buy', 'sell']);

export const createPriceSchema = z.object({
  materialTypeId: z.number().int().positive(),
  kind,
  pricePerKg: z.number().nonnegative().max(1_000_000),
  effectiveFrom: z.coerce.date().optional(),
  factoryId: z.number().int().positive().optional(),
});

export const listPricesSchema = paginationSchema.extend({
  materialTypeId: z.coerce.number().int().positive().optional(),
  kind: kind.optional(),
});

export const currentPricesSchema = z.object({
  at: z.coerce.date().optional(),
  factoryId: z.coerce.number().int().positive().optional(),
});

export type CreatePriceDto = z.infer<typeof createPriceSchema>;
export type ListPricesDto = z.infer<typeof listPricesSchema>;
export type CurrentPricesDto = z.infer<typeof currentPricesSchema>;
