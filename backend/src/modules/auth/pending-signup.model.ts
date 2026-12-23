import { Schema, model } from 'mongoose';

/**
 * A signup waiting for its email code. Nothing is created (no organization, no user) until the code is
 * confirmed. Holds only a password hash and a code hash; MongoDB deletes the record when it expires.
 */
const pendingSignupSchema = new Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    organizationName: { type: String, required: true },
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    passwordHash: { type: String, required: true },
    timezone: String,
    /** Hash of the secret only the browser that started the signup holds. */
    tokenHash: { type: String, required: true },
    codeHash: { type: String, required: true },
    codeExpiresAt: { type: Date, required: true },
    /** Wrong codes entered for the current code; too many and a new code must be requested. */
    attempts: { type: Number, default: 0 },
    /** Codes sent so far (first one included). */
    sends: { type: Number, default: 1 },
    lastSentAt: { type: Date, required: true },
    ip: String,
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
pendingSignupSchema.index({ email: 1 }, { unique: true });
pendingSignupSchema.index({ tokenHash: 1 });
pendingSignupSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const PendingSignupModel = model('PendingSignup', pendingSignupSchema);
