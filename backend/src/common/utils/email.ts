import { z } from 'zod';
const emailSchema = z.string().email();
export const normalizeEmail = (raw: unknown): string | null => {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim().toLowerCase();
  if (!s) return null;
  return emailSchema.safeParse(s).success ? s : null;
};
