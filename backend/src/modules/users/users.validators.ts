import { z } from 'zod';
import { ROLES } from '../permissions/permissions';
import { USER_STATUSES } from './user.model';
import { paginationSchema } from '../../common/utils/pagination';

export const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Invalid id');
export const idParams = z.object({ id: objectId });
export const listUsersQuery = paginationSchema.extend({ role: z.enum(ROLES).optional(), status: z.enum(USER_STATUSES).optional() });
export const inviteSchema = z.object({ email: z.email().transform((e) => e.toLowerCase()), role: z.enum(ROLES) });
export const updateUserSchema = z.object({ role: z.enum(ROLES).optional(), status: z.enum(['active', 'disabled']).optional() });
export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  jobTitle: z.string().trim().max(80).optional(),
  notificationPreferences: z
    .object({
      inApp: z.boolean().optional(),
      email: z.boolean().optional(),
      categories: z.record(z.string(), z.boolean()).optional(),
    })
    .optional(),
});
