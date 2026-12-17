import { Schema, model } from 'mongoose';

export const WORKFLOW_STATUSES = ['draft', 'active', 'paused', 'archived'] as const;
export const RUN_STATUSES = ['running', 'waiting', 'waiting_approval', 'completed', 'failed', 'cancelled'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

const versionSchema = new Schema(
  {
    version: { type: Number, required: true },
    definition: { type: Schema.Types.Mixed, required: true },
    publishedAt: { type: Date, default: () => new Date() },
    publishedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    note: { type: String, maxlength: 500 },
  },
  { _id: false, minimize: false },
);

const workflowSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, maxlength: 2000 },
    status: { type: String, enum: WORKFLOW_STATUSES, default: 'draft' },
    /** Editable working copy. */
    draft: { type: Schema.Types.Mixed, required: true },
    draftUpdatedAt: { type: Date, default: () => new Date() },
    /** Currently published version number (0 = never published). Runs use the published snapshot. */
    publishedVersion: { type: Number, default: 0 },
    /** Denormalised for fast trigger matching. */
    triggerType: { type: String },
    versions: { type: [versionSchema], default: [] },
    settings: {
      allowReentry: { type: Boolean, default: false },
      reentryCooldownHours: { type: Number, default: 24 },
    },
    /** Public key for form / webhook triggers (unguessable). Secret signs webhook payloads. */
    hookKey: { type: String, required: true, unique: true },
    hookSecret: { type: String, required: true, select: false },
    templateKey: { type: String },
    stats: {
      runs: { type: Number, default: 0 },
      completed: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      lastRunAt: Date,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, minimize: false },
);
workflowSchema.index({ organizationId: 1, status: 1, triggerType: 1 });
workflowSchema.index({ organizationId: 1, updatedAt: -1 });
export const WorkflowModel = model('Workflow', workflowSchema);

const stepLogSchema = new Schema(
  {
    stepId: { type: String, required: true },
    type: { type: String, required: true },
    name: String,
    status: { type: String, enum: ['running', 'success', 'failed', 'skipped', 'waiting'], required: true },
    attempt: { type: Number, default: 1 },
    startedAt: { type: Date, default: () => new Date() },
    finishedAt: Date,
    output: Schema.Types.Mixed,
    error: String,
  },
  { _id: false },
);

const runSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    workflowId: { type: Schema.Types.ObjectId, ref: 'Workflow', required: true },
    workflowName: String,
    version: { type: Number, required: true },
    /** Snapshot of the published definition, so editing/republishing never changes in-flight runs. */
    definition: { type: Schema.Types.Mixed, required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
    trigger: {
      type: { type: String, required: true },
      eventKey: { type: String, required: true },
      payload: Schema.Types.Mixed,
    },
    /** Idempotency: one run per workflow per trigger event. */
    idempotencyKey: { type: String, required: true },
    status: { type: String, enum: RUN_STATUSES, default: 'running' },
    currentStepId: String,
    vars: { type: Schema.Types.Mixed, default: {} },
    steps: { type: [stepLogSchema], default: [] },
    error: String,
    failedStepId: String,
    resumeAt: Date,
    approvalId: { type: Schema.Types.ObjectId, ref: 'Approval' },
    lockedUntil: Date,
    retries: { type: Number, default: 0 },
    /** Loop protection: how many workflow hops led here, and which workflows. */
    depth: { type: Number, default: 0 },
    chain: { type: [String], default: [] },
    parentRunId: { type: Schema.Types.ObjectId },
    startedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    startedAt: { type: Date, default: () => new Date() },
    finishedAt: Date,
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, minimize: false },
);
runSchema.index({ organizationId: 1, workflowId: 1, idempotencyKey: 1 }, { unique: true });
runSchema.index({ organizationId: 1, workflowId: 1, createdAt: -1 });
runSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
runSchema.index({ workflowId: 1, customerId: 1, createdAt: -1 });
export const WorkflowRunModel = model('WorkflowRun', runSchema);
