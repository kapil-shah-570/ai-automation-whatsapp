import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { BadRequest } from '../../common/errors';
import { safeUnlink, uploader } from '../../storage/local-storage';
import { audit } from '../audit-logs/audit-logs.service';
import { assertPublicUrl, sniffKbFile } from './extract';
import * as svc from './knowledge.service';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });
const upload = uploader('knowledge', ['pdf', 'docx', 'txt', 'md', 'html', 'htm', 'csv'], 20);

export const knowledgeRouter = Router();
knowledgeRouter.use(authenticate);

knowledgeRouter.get('/', authorize('ai:use'), validate({ query: paginationSchema.extend({ status: z.enum(['pending', 'processing', 'ready', 'failed']).optional() }) }), h(async (req, res) => {
  const r = await svc.listDocuments(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
knowledgeRouter.post('/upload', authorize('knowledge:manage'), upload.single('file'), h(async (req, res) => {
  if (!req.file) throw BadRequest('No file uploaded');
  const kind = await sniffKbFile(req.file.path, req.file.originalname);
  if (!kind) { await safeUnlink(req.file.path); throw BadRequest('File content does not match its extension or is not supported'); }
  const title = String(req.body?.title || req.file.originalname).slice(0, 300);
  const doc = await svc.createDocument(req.auth!.orgId, req.auth!.userId, { title, sourceType: 'file', fileName: req.file.originalname, fileKind: kind, filePath: req.file.path });
  await audit(req, 'knowledge.uploaded', 'knowledge_document', String(doc._id), { kind });
  created(res, doc);
}));
knowledgeRouter.post('/url', authorize('knowledge:manage'), validate({ body: z.object({ url: z.string().url().max(2000), title: z.string().max(300).optional() }) }), h(async (req, res) => {
  await assertPublicUrl(req.body.url); // fail fast; re-validated at fetch time (DNS may change)
  const doc = await svc.createDocument(req.auth!.orgId, req.auth!.userId, { title: req.body.title || req.body.url, sourceType: 'url', url: req.body.url });
  await audit(req, 'knowledge.url_added', 'knowledge_document', String(doc._id));
  created(res, doc);
}));
knowledgeRouter.post('/text', authorize('knowledge:manage'), validate({ body: z.object({ title: z.string().trim().min(1).max(300), text: z.string().min(20).max(500_000) }) }), h(async (req, res) => {
  const doc = await svc.createDocument(req.auth!.orgId, req.auth!.userId, { title: req.body.title, sourceType: 'text', rawText: req.body.text });
  await audit(req, 'knowledge.text_added', 'knowledge_document', String(doc._id));
  created(res, doc);
}));
knowledgeRouter.post('/search', authorize('ai:use'), validate({ body: z.object({ query: z.string().trim().min(2).max(1000), k: z.number().int().min(1).max(10).default(5) }) }), h(async (req, res) => {
  ok(res, (await svc.searchKnowledge(req.auth!.orgId, req.body.query, req.body.k, 0)).results);
}));
knowledgeRouter.get('/:id/chunks', authorize('ai:use'), validate({ params: idParam }), h(async (req, res) => ok(res, await svc.documentChunks(req.auth!.orgId, req.params.id as string))));
knowledgeRouter.patch('/:id', authorize('knowledge:manage'), validate({ params: idParam, body: z.object({ title: z.string().trim().min(1).max(300).optional(), enabled: z.boolean().optional(), tags: z.array(z.string().max(40)).max(20).optional() }) }), h(async (req, res) => {
  ok(res, await svc.updateDocument(req.auth!.orgId, req.params.id as string, req.body));
}));
knowledgeRouter.post('/:id/reprocess', authorize('knowledge:manage'), validate({ params: idParam }), h(async (req, res) => {
  await svc.reprocessDocument(req.auth!.orgId, req.params.id as string);
  ok(res, { queued: true });
}));
knowledgeRouter.delete('/:id', authorize('knowledge:manage'), validate({ params: idParam }), h(async (req, res) => {
  await svc.deleteDocument(req.auth!.orgId, req.params.id as string);
  await audit(req, 'knowledge.deleted', 'knowledge_document', req.params.id as string);
  ok(res, { deleted: true });
}));
