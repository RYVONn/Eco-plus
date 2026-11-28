import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const profitQuerySchema = z
  .object({
    from: day.optional(),
    to: day.optional(),
    supplierId: z.coerce.number().int().positive().optional(),
    factoryId: z.coerce.number().int().positive().optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'from must not be after to', path: ['to'] });

export type ProfitQueryDto = z.infer<typeof profitQuerySchema>;
