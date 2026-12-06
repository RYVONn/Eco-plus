import { z } from 'zod';

export const createFactoryContractSchema = z
  .object({
    factoryId: z.number().int().positive(),
    materialTypeId: z.number().int().positive(),
    kgPerPeriod: z.number().positive().max(10_000_000),
    period: z.enum(['weekly', 'monthly']),
    pricePerKg: z.number().positive().max(100_000),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date().optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.endsAt === undefined || v.endsAt > v.startsAt, {
    message: 'The end date must be after the start date',
    path: ['endsAt'],
  });

export type CreateFactoryContractDto = z.infer<
  typeof createFactoryContractSchema
>;
