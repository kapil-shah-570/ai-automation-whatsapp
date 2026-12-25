import { z } from 'zod';
export const password = z
  .string()
  .min(10, 'At least 10 characters')
  .regex(/[a-z]/, 'Include a lowercase letter')
  .regex(/[A-Z]/, 'Include an uppercase letter')
  .regex(/[0-9]/, 'Include a number');
export const loginSchema = z.object({ email: z.email('Enter a valid email'), password: z.string().min(1, 'Password is required') });
/** Asked of everyone who signs up, with an email code or with Google. */
const accountFields = {
  organizationName: z.string().trim().min(2, 'Organization name is required'),
  fullName: z.string().trim().min(2, 'Your name is required'),
  country: z.string().regex(/^[A-Z]{2}$/, 'Choose a country'),
  phone: z
    .string()
    .trim()
    .min(1, 'Mobile number is required')
    .refine((v) => /^\+?[\d\s().-]{7,25}$/.test(v) && v.replace(/\D/g, '').length >= 7, 'Enter a valid mobile number with country code'),
};
export const googleSignupSchema = z.object(accountFields);
export const registerSchema = z
  .object({
    ...accountFields,
    email: z.email('Enter a valid email'),
    password,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });
export const signupCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });
export const forgotSchema = z.object({ email: z.email('Enter a valid email') });
export const resetSchema = z.object({ password, confirm: z.string() }).refine((d) => d.password === d.confirm, { message: 'Passwords do not match', path: ['confirm'] });
export const acceptSchema = z.object({ fullName: z.string().trim().min(2, 'Your name is required'), password, confirm: z.string() }).refine((d) => d.password === d.confirm, { message: 'Passwords do not match', path: ['confirm'] });
