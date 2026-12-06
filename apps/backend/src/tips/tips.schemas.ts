import { z } from 'zod';

export const createTipSchema = z
  .object({
    title: z.string().trim().min(2).max(100),
    body: z.string().trim().min(2).max(600),
    audience: z.enum(['all', 'citizen', 'business', 'cafe']).default('all'),
    notify: z.boolean().default(false),
  })
  .strict();
export type CreateTipDto = z.infer<typeof createTipSchema>;

export const setTipActiveSchema = z.object({ isActive: z.boolean() }).strict();
export type SetTipActiveDto = z.infer<typeof setTipActiveSchema>;
