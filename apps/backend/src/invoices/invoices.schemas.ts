import { z } from 'zod';

export const PAYMENT_METHODS = ['cash', 'transfer', 'wallet'] as const;

/** A transfer or wallet payment needs the receipt photo; cash does not. */
export const paymentProofSchema = z
  .object({
    method: z.enum(PAYMENT_METHODS),
    proofUrl: z
      .string()
      .regex(
        /^\/uploads\/[a-f0-9]{32}\.(png|jpg|jpeg)$/,
        'Upload the photo first and pass the url you got back',
      )
      .optional(),
  })
  .refine((v) => v.method === 'cash' || v.proofUrl !== undefined, {
    message: 'Attach the transfer receipt photo',
    path: ['proofUrl'],
  });

export type PaymentProofDto = z.infer<typeof paymentProofSchema>;
