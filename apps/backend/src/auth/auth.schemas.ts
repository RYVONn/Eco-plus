import { z } from 'zod';

const phone = z.string().regex(/^\+?[0-9]{8,15}$/, 'Use digits only, 8 to 15 long, optional leading +');

// bcrypt only uses the first 72 bytes, so longer passwords are refused instead of silently cut.
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v), 'Password needs at least one letter and one number');

export const registerSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    phone: phone.optional(),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    password,
    role: z.enum(['citizen', 'business', 'driver', 'employee', 'factory', 'admin']),
    businessName: z.string().trim().min(2).max(120).optional(),
    businessType: z.string().trim().min(2).max(60).optional(),
    commercialRegNo: z.string().trim().min(5, 'Commercial register number is too short').max(30).regex(/^[A-Za-z0-9\-\/ ]+$/, 'Use letters, digits, - or /').optional(),
    licenseNo: z.string().trim().min(3).max(40).optional(),
    companyName: z.string().trim().min(2).max(120).optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.phone && !v.email) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Provide a phone number or an email' });
    }
    if (v.role === 'driver' && !v.licenseNo) ctx.addIssue({ code: 'custom', path: ['licenseNo'], message: 'Required for drivers' });
    if (v.role === 'factory' && !v.companyName) ctx.addIssue({ code: 'custom', path: ['companyName'], message: 'Required for buyers' });
    if ((v.role === 'business' || v.role === 'factory') && !v.commercialRegNo) ctx.addIssue({ code: 'custom', path: ['commercialRegNo'], message: 'Commercial register number is required' });
    if (v.role === 'business') {
      if (!v.businessName) ctx.addIssue({ code: 'custom', path: ['businessName'], message: 'Required for businesses' });
      if (!v.businessType) ctx.addIssue({ code: 'custom', path: ['businessType'], message: 'Required for businesses' });
    }
  });

export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(72),
  totpCode: z.string().trim().regex(/^[0-9]{6}$/).optional(),
});

export const totpCodeSchema = z.object({ code: z.string().trim().regex(/^[0-9]{6}$/) });
export type TotpCodeDto = z.infer<typeof totpCodeSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});

export const otpRequestSchema = z.object({ phone });

export const otpVerifySchema = z.object({
  phone,
  code: z.string().regex(/^[0-9]{6}$/, 'The code is 6 digits'),
  name: z.string().trim().min(2).max(100).optional(),
});

export const forgotPasswordSchema = z.object({ identifier: z.string().trim().min(3).max(254) });

export const resetPasswordSchema = z.object({
  identifier: z.string().trim().min(3).max(254),
  code: z.string().regex(/^[0-9]{6}$/, 'The code is 6 digits'),
  newPassword: password,
});

export type ForgotPasswordDto = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordDto = z.infer<typeof resetPasswordSchema>;
export type OtpRequestDto = z.infer<typeof otpRequestSchema>;
export type OtpVerifyDto = z.infer<typeof otpVerifySchema>;
export type RegisterDto = z.infer<typeof registerSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
export type RefreshDto = z.infer<typeof refreshSchema>;
