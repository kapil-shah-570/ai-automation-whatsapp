import { Schema, model } from 'mongoose';

export const IMPORT_STATUSES = ['uploaded', 'queued', 'processing', 'completed', 'failed', 'cancelling', 'cancelled'] as const;

const importSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    fileName: { type: String, required: true },
    filePath: { type: String, required: true, select: false },
    fileKind: { type: String, enum: ['csv', 'xlsx'], required: true },
    fileSize: Number,
    headers: [String],
    preview: { type: [Schema.Types.Mixed], default: [] },
    suggestedMapping: { type: Map, of: String },
    mapping: { type: Map, of: String },
    options: {
      duplicateStrategy: { type: String, enum: ['skip', 'update'], default: 'skip' },
      defaultCountry: String,
      tags: [String],
      source: String,
      consentWhatsapp: { type: String, enum: ['unknown', 'opted_in'], default: 'unknown' },
      consentEmail: { type: String, enum: ['unknown', 'opted_in'], default: 'unknown' },
      consentConfirmed: Boolean,
    },
    status: { type: String, enum: IMPORT_STATUSES, default: 'uploaded' },
    totalRows: { type: Number, default: 0 },
    processedRows: { type: Number, default: 0 },
    createdCount: { type: Number, default: 0 },
    updatedCount: { type: Number, default: 0 },
    skippedCount: { type: Number, default: 0 },
    errorCount: { type: Number, default: 0 },
    errors: { type: [{ _id: false, row: Number, field: String, message: String, value: String }], default: [], select: false },
    errorReportPath: { type: String, select: false },
    failureReason: String,
    startedAt: Date,
    completedAt: Date,
  },
  { timestamps: true, toJSON: { flattenMaps: true }, toObject: { flattenMaps: true }, suppressReservedKeysWarning: true },
);
importSchema.index({ organizationId: 1, createdAt: -1 });
export const CustomerImportModel = model('CustomerImport', importSchema);
