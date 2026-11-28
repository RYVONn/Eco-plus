import { z } from 'zod';

export const sellSchema = z.object({
  factoryId: z.number().int().positive(),
  materialTypeId: z.number().int().positive(),
});

export type SellDto = z.infer<typeof sellSchema>;
