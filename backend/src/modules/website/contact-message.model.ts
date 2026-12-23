import { Schema, model } from 'mongoose';

export const CONTACT_TOPICS = ['demo', 'sales', 'support', 'partnership', 'other'] as const;
export const CONTACT_STATUSES = ['new', 'replied', 'closed'] as const;

/** A message sent from the public "Contact us" page. Read by the platform owner (super admin) in the admin console. */
const contactMessageSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 200 },
    phone: { type: String, trim: true, maxlength: 40 },
    company: { type: String, trim: true, maxlength: 160 },
    topic: { type: String, enum: CONTACT_TOPICS, default: 'other' },
    message: { type: String, required: true, trim: true, maxlength: 5000 },
    status: { type: String, enum: CONTACT_STATUSES, default: 'new' },
    note: { type: String, maxlength: 2000 },
    /** For spotting abuse only. */
    ip: String,
    userAgent: { type: String, maxlength: 300 },
  },
  { timestamps: true },
);
contactMessageSchema.index({ status: 1, createdAt: -1 });
contactMessageSchema.index({ createdAt: -1 });
export const ContactMessageModel = model('ContactMessage', contactMessageSchema);
