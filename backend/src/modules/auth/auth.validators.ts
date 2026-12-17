import { z } from 'zod';
import { isValidTimezone } from '../../common/utils/timezone';

export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .regex(/[a-z]/, 'Password needs a lowercase letter')
  .regex(/[A-Z]/, 'Password needs an uppercase letter')
  .regex(/[0-9]/, 'Password needs a number');

export const registerSchema = z.object({
  organizationName: z.string().trim().min(2).max(160),
  fullName: z.string().trim().min(2).max(120),
  email: z.email().transform((e) => e.toLowerCase()),
  password: passwordSchema,
  /** Browser timezone, so quiet hours and schedules use the owner's local time. */
  timezone: z.string().max(60).refine(isValidTimezone).optional().catch(undefined),
});
export const loginSchema = z.object({ email: z.email().transform((e) => e.toLowerCase()), password: z.string().min(1).max(128) });
export const forgotSchema = z.object({ email: z.email().transform((e) => e.toLowerCase()) });
export const resetSchema = z.object({ token: z.string().min(32).max(128), password: passwordSchema });
export const verifyEmailSchema = z.object({ token: z.string().min(32).max(128) });
export const acceptInviteSchema = z.object({ token: z.string().min(32).max(128), fullName: z.string().trim().min(2).max(120), password: passwordSchema });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema });
