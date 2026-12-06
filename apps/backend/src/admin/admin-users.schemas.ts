import { z } from 'zod';
import { paginationSchema } from '../common/pagination.js';

export const listUsersSchema = paginationSchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
  role: z.enum(['citizen', 'business', 'driver', 'employee', 'admin', 'factory']).optional(),
  isActive: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});
export type ListUsersDto = z.infer<typeof listUsersSchema>;

const phone = z.string().regex(/^\+?[0-9]{8,15}$/, 'Use digits only, 8 to 15 long, optional leading +');

export const createStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    phone: phone.optional(),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    password: z
      .string()
      .min(8)
      .max(72)
      .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v), 'Password needs at least one letter and one number'),
    role: z.enum(['employee', 'admin']),
    warehouseId: z.number().int().positive().optional(),
    position: z.string().trim().min(2).max(60).optional(),
  })
  .strict()
  .refine((v) => v.phone || v.email, { path: ['phone'], message: 'Provide a phone number or an email' });
export type CreateStaffDto = z.infer<typeof createStaffSchema>;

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

export const adjustPointsSchema = z
  .object({
    points: z.number().int().min(-100_000).max(100_000).refine((v) => v !== 0, 'Points cannot be zero'),
    reason: z.string().trim().min(3).max(200),
  })
  .strict();
export type AdjustPointsDto = z.infer<typeof adjustPointsSchema>;
