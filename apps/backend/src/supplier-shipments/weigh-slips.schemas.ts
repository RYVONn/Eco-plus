import { z } from 'zod';

// Multipart fields arrive as text. Weights are kept as text so no float ever touches them.
export const weight = z.string().trim().regex(/^\d{1,9}(\.\d{1,3})?$/, 'Use a number with at most 3 decimals');
const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export const createSlipSchema = z.object({
  side: z.enum(['pickup', 'factory']),
  weightKg: weight,
  grossKg: z.preprocess(blankToUndefined, weight.optional()),
  tareKg: z.preprocess(blankToUndefined, weight.optional()),
  signedByName: z.string().trim().min(1).max(120),
  signedByRole: z.string().trim().min(1).max(60),
  slipNumber: z.preprocess(blankToUndefined, z.string().trim().min(1).max(60).optional()),
});

export type CreateSlipDto = z.infer<typeof createSlipSchema>;
