import { z } from 'zod';

export const CONTACT_TOPICS = [
  { value: 'demo', label: 'Book a demo' },
  { value: 'sales', label: 'Pricing & sales' },
  { value: 'support', label: 'Help with my account' },
  { value: 'partnership', label: 'Partnership' },
  { value: 'other', label: 'Something else' },
] as const;

const optional = (max: number) => z.string().trim().max(max).optional().or(z.literal(''));

/** Same rules as the backend (POST /website/contact). */
export const contactSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name').max(120),
  email: z.email('Please enter a valid email').max(200),
  phone: optional(40),
  company: optional(160),
  topic: z.enum(['demo', 'sales', 'support', 'partnership', 'other']),
  message: z.string().trim().min(10, 'Please write at least 10 characters').max(5000, 'Please keep it under 5000 characters'),
  /** Hidden from people; bots fill it in, and the server then ignores the message. */
  website: z.string().max(200).optional(),
});

export type ContactForm = z.infer<typeof contactSchema>;

/** Drop empty optional fields so the server gets only what was filled in. */
export const toPayload = (v: ContactForm) =>
  Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '' && x !== undefined));
