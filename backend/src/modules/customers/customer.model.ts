import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';

export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'customer', 'lost'] as const;
export const CONSENT_STATUSES = ['opted_in', 'opted_out', 'unknown'] as const;
export const CHANNELS = ['whatsapp', 'email', 'sms'] as const;

const consentChannel = new Schema(
  {
    status: { type: String, enum: CONSENT_STATUSES, default: 'unknown' },
    updatedAt: Date,
    source: String, // e.g. 'import', 'form', 'whatsapp_keyword', 'unsubscribe_link', 'manual'
    note: String,
  },
  { _id: false },
);

const customerSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    fullName: { type: String, required: true, trim: true, maxlength: 200 },
    phone: { type: String, trim: true }, // E.164
    email: { type: String, trim: true, lowercase: true },
    companyName: { type: String, trim: true, maxlength: 200 },
    address: {
      line1: String, line2: String, city: String, state: String, postalCode: String,
    },
    country: { type: String, uppercase: true, trim: true, maxlength: 2 },
    category: { type: String, trim: true },
    tags: { type: [String], default: [] },
    source: { type: String, trim: true, default: 'manual' },
    leadStatus: { type: String, enum: LEAD_STATUSES, default: 'new' },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String, maxlength: 10000 },
    consent: {
      whatsapp: { type: consentChannel, default: () => ({}) },
      email: { type: consentChannel, default: () => ({}) },
      sms: { type: consentChannel, default: () => ({}) },
    },
    preferredLanguage: { type: String, default: 'en' },
    communicationPreferences: {
      preferredChannel: { type: String, enum: ['whatsapp', 'email', 'sms', 'none'], default: 'whatsapp' },
      doNotContact: { type: Boolean, default: false },
    },
    customFields: { type: Map, of: Schema.Types.Mixed, default: {} },
    lastActivityAt: { type: Date, default: () => new Date() },
    lastContactedAt: Date,
    lastInboundAt: Date,
    /** The file that created this contact. */
    importId: { type: Schema.Types.ObjectId, ref: 'CustomerImport' },
    /** Every imported file this contact was in (one person can be in several Excel files). */
    importIds: { type: [Schema.Types.ObjectId], ref: 'CustomerImport', default: [] },
    archivedAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, toJSON: { flattenMaps: true }, toObject: { flattenMaps: true } },
);

// Duplicate prevention within an organization (phone/email unique when present).
customerSchema.index({ organizationId: 1, phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: 'string' } } });
customerSchema.index({ organizationId: 1, email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
customerSchema.index({ organizationId: 1, createdAt: -1 });
customerSchema.index({ organizationId: 1, tags: 1 });
customerSchema.index({ organizationId: 1, leadStatus: 1 });
customerSchema.index({ organizationId: 1, assignedTo: 1 });
customerSchema.index({ organizationId: 1, archivedAt: 1 });
customerSchema.index({ organizationId: 1, importIds: 1 });
customerSchema.index({ organizationId: 1, importId: 1 });
customerSchema.index({ organizationId: 1, lastActivityAt: -1 });
customerSchema.index({ fullName: 'text', email: 'text', companyName: 'text', phone: 'text' });

export type Customer = InferSchemaType<typeof customerSchema>;
export type CustomerDoc = HydratedDocument<Customer>;
export const CustomerModel = model('Customer', customerSchema);
