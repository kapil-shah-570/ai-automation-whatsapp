import { z } from 'zod';
export const password = z
  .string()
  .min(10, 'At least 10 characters')
  .regex(/[a-z]/, 'Include a lowercase letter')
  .regex(/[A-Z]/, 'Include an uppercase letter')
  .regex(/[0-9]/, 'Include a number');
export const loginSchema = z.object({ email: z.email('Enter a valid email'), password: z.string().min(1, 'Password is required') });
export const registerSchema = z.object({
  organizationName: z.string().trim().min(2, 'Organization name is required'),
  fullName: z.string().trim().min(2, 'Your name is required'),
  email: z.email('Enter a valid email'),
  password,
});
export const forgotSchema = z.object({ email: z.email('Enter a valid email') });
export const resetSchema = z.object({ password, confirm: z.string() }).refine((d) => d.password === d.confirm, { message: 'Passwords do not match', path: ['confirm'] });
export const acceptSchema = z.object({ fullName: z.string().trim().min(2, 'Your name is required'), password, confirm: z.string() }).refine((d) => d.password === d.confirm, { message: 'Passwords do not match', path: ['confirm'] });
