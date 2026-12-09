import { Schema, model } from 'mongoose';

/** Dead-letter record: jobs that exhausted all retries. Allows inspection and safe manual retry. */
const failedJobSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', index: true },
    queue: { type: String, required: true },
    jobName: { type: String, required: true },
    jobId: { type: String, required: true },
    data: Schema.Types.Mixed,
    error: String,
    stack: String,
    attemptsMade: Number,
    status: { type: String, enum: ['failed', 'retried', 'discarded'], default: 'failed', index: true },
    retriedAt: Date,
    retriedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
failedJobSchema.index({ organizationId: 1, createdAt: -1 });
export const FailedJobModel = model('FailedJob', failedJobSchema);
