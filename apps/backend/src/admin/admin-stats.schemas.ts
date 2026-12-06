import { z } from 'zod';

export const statsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30),
});
export type StatsQueryDto = z.infer<typeof statsQuerySchema>;

export const reportQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(60).default(12),
});
export type ReportQueryDto = z.infer<typeof reportQuerySchema>;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
/** Both ends are inclusive Cairo calendar days. */
export const overviewQuerySchema = z
  .object({ from: day.optional(), to: day.optional() })
  .refine((v) => v.from === undefined || v.to === undefined || v.from <= v.to, {
    message: 'from must not be after to',
    path: ['to'],
  });
export type OverviewQueryDto = z.infer<typeof overviewQuerySchema>;
