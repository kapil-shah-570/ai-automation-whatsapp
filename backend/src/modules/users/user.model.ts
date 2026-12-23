import { Schema, model, type InferSchemaType } from 'mongoose';
import { ROLES } from '../permissions/permissions';

const userSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    passwordHash: { type: String, select: false },
    role: { type: String, enum: ROLES, default: 'employee' },
    status: { type: String, enum: ['active', 'disabled'], default: 'active', index: true },
    emailVerified: { type: Boolean, default: false },
    emailVerifyTokenHash: { type: String, select: false },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    lastLoginAt: Date,
    /** Last time this person used the app (updated at most once a minute). */
    lastSeenAt: Date,
    /** Set by an admin "sign out everywhere": access tokens issued before this are rejected. */
    sessionsRevokedAt: Date,
    phone: String,
    jobTitle: String,
    notificationPreferences: {
      inApp: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
      categories: {
        approvals: { type: Boolean, default: true },
        campaigns: { type: Boolean, default: true },
        failures: { type: Boolean, default: true },
        integrations: { type: Boolean, default: true },
        conversations: { type: Boolean, default: true },
        system: { type: Boolean, default: true },
      },
    },
  },
  { timestamps: true },
);
userSchema.index({ organizationId: 1, role: 1 });

export type User = InferSchemaType<typeof userSchema>;
export const UserModel = model('User', userSchema);

export const publicUser = (u: Record<string, any>) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
  id: String(u._id),
  organizationId: String(u.organizationId),
  email: u.email,
  fullName: u.fullName,
  role: u.role,
  status: u.status,
  emailVerified: u.emailVerified,
  phone: u.phone,
  jobTitle: u.jobTitle,
  lastLoginAt: u.lastLoginAt,
  lastSeenAt: u.lastSeenAt,
  notificationPreferences: u.notificationPreferences,
  createdAt: u.createdAt,
});
