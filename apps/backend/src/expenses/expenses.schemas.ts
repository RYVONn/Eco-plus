import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const createExpenseSchema = z
  .object({
    category: z.enum([
      'electricity',
      'fuel',
      'rent',
      'salaries',
      'maintenance',
      'other',
    ]),
    amount: z.number().positive().max(100_000_000),
    spentOn: day.optional(),
    method: z.enum(['cash', 'transfer', 'wallet']).optional(),
    note: z.string().trim().max(300).optional(),
    receiptUrl: z
      .string()
      .regex(
        /^\/uploads\/[a-f0-9]{32}\.(png|jpg|jpeg)$/,
        'Upload the photo first and pass the url you got back',
      )
      .optional(),
  })
  .strict();
export type CreateExpenseDto = z.infer<typeof createExpenseSchema>;

export const rangeQuerySchema = z
  .object({ from: day.optional(), to: day.optional() })
  .refine((v) => v.from === undefined || v.to === undefined || v.from <= v.to, {
    message: 'from must not be after to',
    path: ['to'],
  });
export type RangeQueryDto = z.infer<typeof rangeQuerySchema>;
