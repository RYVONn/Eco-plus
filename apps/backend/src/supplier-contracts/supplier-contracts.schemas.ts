import { z } from 'zod';
import { paginationSchema } from '../common/pagination.js';

const fields = {
  businessUserId: z.number().int().positive(),
  materialTypeId: z.number().int().positive(),
  buyPricePerKg: z.number().nonnegative().max(1_000_000).nullable(),
  tolerancePct: z.number().min(0).max(20),
  expectedMonthlyKg: z.number().nonnegative().max(1_000_000_000),
  pickupSchedule: z.string().trim().min(1).max(200),
  paymentTermsDays: z.number().int().min(0).max(365),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable(),
  isActive: z.boolean(),
  notes: z.string().trim().max(2000).nullable(),
};

const endsAfterStart = (v: { startsAt?: Date; endsAt?: Date | null }) => !v.startsAt || !v.endsAt || v.endsAt > v.startsAt;

export const createContractSchema = z
  .object({
    ...fields,
    buyPricePerKg: fields.buyPricePerKg.optional(),
    endsAt: fields.endsAt.optional(),
    isActive: fields.isActive.optional(),
    notes: fields.notes.optional(),
  })
  .refine(endsAfterStart, { message: 'endsAt must be after startsAt', path: ['endsAt'] });

export const updateContractSchema = z
  .object(fields)
  .omit({ businessUserId: true, materialTypeId: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Send at least one field to change')
  .refine(endsAfterStart, { message: 'endsAt must be after startsAt', path: ['endsAt'] });

export const listContractsSchema = paginationSchema.extend({
  businessUserId: z.coerce.number().int().positive().optional(),
  materialTypeId: z.coerce.number().int().positive().optional(),
  isActive: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

export type CreateContractDto = z.infer<typeof createContractSchema>;
export type UpdateContractDto = z.infer<typeof updateContractSchema>;
export type ListContractsDto = z.infer<typeof listContractsSchema>;
