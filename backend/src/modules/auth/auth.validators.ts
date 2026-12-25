import { z } from 'zod';
import { isValidTimezone } from '../../common/utils/timezone';
import { normalizePhone } from '../../common/utils/phone';
import { env } from '../../config/env';

/**
 * Reads a signup phone number the way people type it: "+977 98…" as is, a local "98…" with the chosen country
 * (or the platform default), and "977 98…" (country code typed without "+").
 */
export const signupPhone = (raw: string, country?: string) => {
  const digits = raw.replace(/\D/g, '');
  return normalizePhone(raw, country || env.DEFAULT_PHONE_COUNTRY)
    ?? (!raw.trim().startsWith('+') && digits.length >= 11 ? normalizePhone(`+${digits}`) : null);
};

export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .regex(/[a-z]/, 'Password needs a lowercase letter')
  .regex(/[A-Z]/, 'Password needs an uppercase letter')
  .regex(/[0-9]/, 'Password needs a number');

const badPhone = 'Enter a valid mobile number for the selected country, e.g. 98XXXXXXXX for Nepal';
/** Asked of everyone who signs up, with an email code or with Google. */
const accountFields = {
  organizationName: z.string().trim().min(2).max(160),
  fullName: z.string().trim().min(2).max(120),
  /** Mobile number; "+977 98…" or local digits with the country below. Stored in international (E.164) form. */
  phone: z.string().trim().min(5, 'Enter your mobile number').max(30),
  /** Two-letter country used for a number typed without "+" (from the browser). */
  country: z.string().regex(/^[A-Za-z]{2}$/).optional().catch(undefined),
  /** Browser timezone, so quiet hours and schedules use the owner's local time. */
  timezone: z.string().max(60).refine(isValidTimezone).optional().catch(undefined),
};

export const registerSchema = z.object({
  ...accountFields,
  email: z.email().transform((e) => e.toLowerCase()),
  password: passwordSchema,
  confirmPassword: z.string().max(128),
}).superRefine((d, ctx) => {
  if (d.password !== d.confirmPassword) ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Passwords do not match' });
  if (!signupPhone(d.phone, d.country)) ctx.addIssue({ code: 'custom', path: ['phone'], message: badPhone });
}).transform(({ confirmPassword: _c, country, ...d }) => ({ ...d, phone: signupPhone(d.phone, country)! }));
export type RegisterInput = z.infer<typeof registerSchema>;

/** Finishing a Google signup: the email comes from Google, never from the form. */
export const googleSignupSchema = z.object(accountFields).superRefine((d, ctx) => {
  if (!signupPhone(d.phone, d.country)) ctx.addIssue({ code: 'custom', path: ['phone'], message: badPhone });
}).transform(({ country, ...d }) => ({ ...d, phone: signupPhone(d.phone, country)! }));
export type GoogleSignupInput = z.infer<typeof googleSignupSchema>;
/** The 6-digit code from the signup email. */
const signupToken = z.string().min(32).max(128);
export const verifySignupSchema = z.object({ signupToken, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from the email') });
export const resendSignupSchema = z.object({ signupToken });
export const loginSchema = z.object({ email: z.email().transform((e) => e.toLowerCase()), password: z.string().min(1).max(128) });
export const forgotSchema = z.object({ email: z.email().transform((e) => e.toLowerCase()) });
export const resetSchema = z.object({ token: z.string().min(32).max(128), password: passwordSchema });
export const verifyEmailSchema = z.object({ token: z.string().min(32).max(128) });
export const acceptInviteSchema = z.object({ token: z.string().min(32).max(128), fullName: z.string().trim().min(2).max(120), password: passwordSchema });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema });
