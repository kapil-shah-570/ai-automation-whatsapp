import { Schema, model } from 'mongoose';

const documentSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, required: true, maxlength: 300 },
    sourceType: { type: String, enum: ['file', 'url', 'text'], required: true },
    fileName: String,
    fileKind: { type: String, enum: ['pdf', 'docx', 'txt', 'md', 'html', 'csv'] },
    filePath: { type: String, select: false },
    url: String,
    rawText: { type: String, select: false, maxlength: 2_000_000 },
    status: { type: String, enum: ['pending', 'processing', 'ready', 'failed'], default: 'pending' },
    error: String,
    enabled: { type: Boolean, default: true },
    tags: [String],
    chunkCount: { type: Number, default: 0 },
    charCount: { type: Number, default: 0 },
    embeddingModel: String,
    processedAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
documentSchema.index({ organizationId: 1, createdAt: -1 });
export const KnowledgeDocumentModel = model('KnowledgeDocument', documentSchema);

const chunkSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    documentId: { type: Schema.Types.ObjectId, ref: 'KnowledgeDocument', required: true },
    index: { type: Number, required: true },
    text: { type: String, required: true },
    embedding: { type: [Number], select: false },
    enabled: { type: Boolean, default: true },
  },
  { timestamps: false },
);
chunkSchema.index({ organizationId: 1, enabled: 1 });
chunkSchema.index({ documentId: 1, index: 1 });
export const KnowledgeChunkModel = model('KnowledgeChunk', chunkSchema);
