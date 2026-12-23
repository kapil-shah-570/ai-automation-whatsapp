import { Schema, model } from 'mongoose';

export const LEAD_SOURCES = ['osm', 'google_places', 'serpapi'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

const leadSearchSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    keyword: { type: String, required: true, maxlength: 120 },
    location: { type: String, required: true, maxlength: 200 },
    radiusKm: { type: Number, default: 5 },
    source: { type: String, enum: LEAD_SOURCES, required: true },
    maxResults: { type: Number, default: 60 },
    enrich: { type: Boolean, default: true },
    /** Look for careers pages / hiring signals on websites (part of the website check). */
    checkHiring: { type: Boolean, default: true },
    /** Collect services & amenities (pool, bar, spa…). With Google this uses Google's detailed place fields. */
    details: { type: Boolean, default: true },
    /** Also search Google Jobs through SerpAPI for companies that are hiring (paid credits). */
    checkJobs: { type: Boolean, default: false },
    status: { type: String, enum: ['queued', 'searching', 'enriching', 'done', 'failed'], default: 'queued' },
    progress: { found: { type: Number, default: 0 }, enriched: { type: Number, default: 0 }, toEnrich: { type: Number, default: 0 }, jobs: { type: Number, default: 0 }, hiringCompanies: { type: Number, default: 0 } },
    center: { lat: Number, lng: Number, label: String },
    error: String,
    completedAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
leadSearchSchema.index({ organizationId: 1, createdAt: -1 });
export const LeadSearchModel = model('LeadSearch', leadSearchSchema);

const leadSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    searchId: { type: Schema.Types.ObjectId, ref: 'LeadSearch', required: true },
    source: { type: String, enum: LEAD_SOURCES, required: true },
    sourceId: { type: String, required: true },
    name: { type: String, required: true, maxlength: 300 },
    category: String,
    address: { full: String, street: String, city: String, postalCode: String, country: String },
    phone: String,
    phones: { type: [String], default: [] },
    email: String,
    emails: { type: [String], default: [] },
    website: String,
    socials: { type: Map, of: String, default: {} },
    rating: Number,
    reviews: Number,
    openingHours: String,
    location: { lat: Number, lng: Number },
    mapsUrl: String,
    /** Services & amenities: keys from insights.AMENITIES (pool, bar, nightclub, spa, wifi…). */
    amenities: { type: [String], default: [] },
    priceLevel: Number,
    hiring: {
      status: { type: String, enum: ['unknown', 'hiring', 'no_openings', 'not_found'], default: 'unknown' },
      international: { type: Boolean, default: false },
      signals: { type: [String], default: [] },
      jobs: { type: [{ _id: false, title: String, url: String, source: String }], default: [] },
      careersUrl: String,
      checkedAt: Date,
    },
    enrichedAt: Date,
    enrichError: String,
    status: { type: String, enum: ['new', 'imported', 'duplicate', 'skipped'], default: 'new' },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
  },
  { timestamps: true },
);
leadSchema.index({ searchId: 1, sourceId: 1 }, { unique: true });
leadSchema.index({ organizationId: 1, searchId: 1, createdAt: 1 });
leadSchema.index({ searchId: 1, amenities: 1 });
leadSchema.index({ searchId: 1, 'hiring.status': 1, 'hiring.international': 1 });
export const LeadModel = model('Lead', leadSchema);
