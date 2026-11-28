import { z } from 'zod';
import { paginationSchema } from '../common/pagination.js';

export const listUsersSchema = paginationSchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
  role: z.enum(['citizen', 'business', 'driver', 'employee', 'admin', 'factory']).optional(),
  isActive: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});
export type ListUsersDto = z.infer<typeof listUsersSchema>;

export const updateUserSchema = z
  .object({
    isActive: z.boolean().optional(),
    role: z.enum(['employee', 'admin']).optional(),
  })
  .strict()
  .refine((v) => v.isActive !== undefined || v.role !== undefined, { message: 'Send isActive or role' });
export type UpdateUserDto = z.infer<typeof updateUserSchema>;

export const updateLevelSchema = z
  .object({
    name: z.string().trim().min(1).max(40).optional(),
    minPoints: z.number().int().min(0).max(10_000_000).optional(),
    multiplier: z.number().min(1).max(10).multipleOf(0.01).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Send at least one field' });
export type UpdateLevelDto = z.infer<typeof updateLevelSchema>;
