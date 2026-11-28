import { z } from 'zod';

const co2Source = z.string().trim().min(3).max(300);
const needsSource = { message: 'A CO2 factor needs its source (co2Source)', path: ['co2Source'] };

export const createMaterialSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    pointFactor: z.number().positive().max(1000),
    pricePerKg: z.number().nonnegative().max(1_000_000),
    co2KgPerKg: z.number().nonnegative().max(1000).optional(),
    co2Source: co2Source.optional(),
  })
  .refine((v) => v.co2KgPerKg === undefined || v.co2Source !== undefined, needsSource);

export const updateMaterialSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    pointFactor: z.number().positive().max(1000),
    pricePerKg: z.number().nonnegative().max(1_000_000),
    co2KgPerKg: z.number().nonnegative().max(1000).nullable(),
    co2Source: co2Source.nullable(),
    isActive: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Send at least one field to change')
  .refine((v) => typeof v.co2KgPerKg !== 'number' || (typeof v.co2Source === 'string'), needsSource);

export type CreateMaterialDto = z.infer<typeof createMaterialSchema>;
export type UpdateMaterialDto = z.infer<typeof updateMaterialSchema>;
