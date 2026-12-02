import { z } from 'zod';
import { LABEL_CLASSES } from './dataset.js';

const fraction = z.number().min(0).max(1);

export const labelSchema = z.object({
  contentType: z.enum(LABEL_CLASSES),
  fillLevel: fraction,
  contamination: fraction,
});

export const queueQuerySchema = z.object({
  status: z.enum(['unlabeled', 'labeled']).default('unlabeled'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  // Blind by default: the labeller does not see what the AI or the user said, so the label is not biased by it.
  blind: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
});

export type LabelDto = z.infer<typeof labelSchema>;
export type QueueQueryDto = z.infer<typeof queueQuerySchema>;
