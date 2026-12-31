import { Schema, model, type InferSchemaType } from 'mongoose';
import { ROLES } from '../permissions/permissions';

export const USER_STATUSES = ['active', 'disabled', 'pending', 'rejected'] as const;

const userSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    passwordHash: { type: String, select: false },
    /** When the password was last set or changed (missing on accounts older than this field). */
    passwordChangedAt: Date,
    /** Google account linked to this person (Google's permanent id, not the email). */
    googleId: String,
    /** How the account was made. Missing on accounts older than this field. */
    signupMethod: { type: String, enum: ['email', 'google', 'invitation', 'setup'] },
    /** Set only for the .env admin (see env-admin.ts). */
    platformOwner: { type: Boolean },
    role: { type: String, enum: ROLES, default: 'employee' },
    /** pending = signed up, waiting for an admin; rejected = an admin said no. Only active accounts can sign in. */
    status: { type: String, enum: USER_STATUSES, default: 'active', index: true },
    /** Who accepted or rejected the signup, and when. */
    decidedAt: Date,
    decidedByEmail: String,
    rejectReason: { type: String, maxlength: 300 },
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
userSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });
userSchema.index({ createdAt: -1 });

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
  signupMethod: u.signupMethod,
  phone: u.phone,
  jobTitle: u.jobTitle,
  lastLoginAt: u.lastLoginAt,
  lastSeenAt: u.lastSeenAt,
  notificationPreferences: u.notificationPreferences,
  createdAt: u.createdAt,
});
