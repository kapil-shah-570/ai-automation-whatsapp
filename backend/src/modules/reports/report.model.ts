import { Schema, model } from 'mongoose';

export const REPORT_TYPES = ['customers', 'messages', 'campaigns', 'workflow_runs', 'ai_interactions', 'audit_logs'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];
export const FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;

/** A recurring report: generated on schedule, stored, and recipients get a (login-protected) download link. */
const scheduledReportSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    type: { type: String, enum: REPORT_TYPES, required: true },
    frequency: { type: String, enum: FREQUENCIES, required: true },
    /** Hour of day (org time zone) to run. */
    hour: { type: Number, min: 0, max: 23, default: 8 },
    recipients: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    active: { type: Boolean, default: true },
    nextRunAt: { type: Date, required: true },
    lastRunAt: Date,
    lastRunId: { type: Schema.Types.ObjectId, ref: 'ReportRun' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
scheduledReportSchema.index({ active: 1, nextRunAt: 1 });
export const ScheduledReportModel = model('ScheduledReport', scheduledReportSchema);

const reportRunSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    type: { type: String, enum: REPORT_TYPES, required: true },
    scheduledReportId: { type: Schema.Types.ObjectId, ref: 'ScheduledReport' },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    status: { type: String, enum: ['running', 'completed', 'failed'], default: 'running' },
    rows: { type: Number, default: 0 },
    bytes: Number,
    filePath: { type: String, select: false },
    error: String,
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
reportRunSchema.index({ organizationId: 1, createdAt: -1 });
reportRunSchema.index({ expiresAt: 1 });
export const ReportRunModel = model('ReportRun', reportRunSchema);
