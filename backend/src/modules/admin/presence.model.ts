import { Schema, model } from 'mongoose';

/**
 * One record per person per day they used the app (day in the organization's time zone).
 * `minutes` counts the minutes in which they made at least one request: a good measure of time spent working.
 */
const userActiveDaySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    minutes: { type: Number, default: 0 },
    firstSeenAt: Date,
    lastSeenAt: Date,
  },
  { timestamps: false, versionKey: false },
);
userActiveDaySchema.index({ organizationId: 1, userId: 1, date: 1 }, { unique: true });
userActiveDaySchema.index({ organizationId: 1, date: 1 });
userActiveDaySchema.index({ date: 1 });
export const UserActiveDayModel = model('UserActiveDay', userActiveDaySchema);
