import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const money = z.number().positive().max(10_000_000);

export const setPaySchema = z
  .object({
    mode: z.enum(['monthly', 'per_shift', 'per_kg']),
    monthlySalary: money.optional(),
    rate: money.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.mode === 'monthly' && v.monthlySalary === undefined)
      ctx.addIssue({
        code: 'custom',
        path: ['monthlySalary'],
        message: 'Give the monthly salary',
      });
    if (v.mode !== 'monthly' && v.rate === undefined)
      ctx.addIssue({
        code: 'custom',
        path: ['rate'],
        message: 'Give the rate',
      });
  });
export type SetPayDto = z.infer<typeof setPaySchema>;

export const adjustmentSchema = z
  .object({
    kind: z.enum(['bonus', 'deduction']),
    amount: money,
    reason: z.string().trim().min(3).max(200),
  })
  .strict();
export type AdjustmentDto = z.infer<typeof adjustmentSchema>;

export const paymentSchema = z
  .object({
    amount: money,
    method: z.enum(['cash', 'transfer', 'wallet']),
    note: z.string().trim().max(200).optional(),
    receiptUrl: z
      .string()
      .regex(/^\/uploads\/[a-f0-9]{32}\.(png|jpg|jpeg)$/)
      .optional(),
    from: day,
    to: day,
  })
  .strict()
  .refine((v) => v.from <= v.to, {
    message: 'from must not be after to',
    path: ['to'],
  });
export type PaymentDto = z.infer<typeof paymentSchema>;
