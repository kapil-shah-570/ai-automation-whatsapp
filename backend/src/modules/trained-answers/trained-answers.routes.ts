import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { audit } from '../audit-logs/audit-logs.service';
import { BadRequest } from '../../common/errors';
import { safeUnlink, uploader } from '../../storage/local-storage';
import { sniffFileKind } from '../customer-import/import.parser';
import { extractText, fetchUrlText, sniffKbFile } from '../knowledge-base/extract';
import * as svc from './trained-answers.service';
import { answersXlsx, findAnswers, readTables } from './read-source';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idParam = z.object({ id: oid });
const channels = z.array(z.enum(['whatsapp', 'email'])).max(2);
const base = {
  question: z.string().trim().min(2).max(500),
  answer: z.string().trim().min(1).max(4000),
  variations: z.array(z.string().max(300)).max(30).optional(),
  mode: z.enum(['exact', 'ai']).optional(),
  channels: channels.optional(),
  keywords: z.array(z.string().max(40)).max(6).optional(),
  category: z.string().max(60).optional(),
  enabled: z.boolean().optional(),
};
const qaBody = z.object(base);
const upload = uploader('training', ['xlsx', 'csv', 'pdf', 'docx', 'txt', 'md', 'html', 'htm'], 10);
const boolish = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean().optional());

/** Questions customers ask and the answers the auto-reply gives. Everything here belongs to the caller's business account. */
export const trainedAnswersRouter = Router();
trainedAnswersRouter.use(authenticate);

trainedAnswersRouter.get('/', authorize('ai:use'), validate({ query: paginationSchema.extend({ enabled: boolish, source: z.enum(['manual', 'suggested', 'bulk', 'conversation']).optional(), mode: z.enum(['exact', 'ai']).optional() }) }), h(async (req, res) => {
  const r = await svc.listTrained(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
trainedAnswersRouter.get('/state', authorize('ai:use'), h(async (req, res) => ok(res, await svc.trainingState(req.auth!.orgId))));

trainedAnswersRouter.get('/export', authorize('ai:use'), validate({ query: z.object({ template: boolish }) }), h(async (req, res) => {
  const buf = await answersXlsx(req.auth!.orgId, !!(req.vquery as { template?: boolean }).template);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="trained-answers.xlsx"');
  res.send(buf);
}));

/** Reads a file and shows what is in it: rows of a spreadsheet, or questions found in a document. Saves nothing; the file is deleted. */
trainedAnswersRouter.post('/read/file', authorize('knowledge:manage'), upload.single('file'), h(async (req, res) => {
  const file = req.file;
  if (!file) throw BadRequest('No file uploaded');
  try {
    if (/\.(xlsx|csv)$/i.test(file.originalname)) {
      const kind = await sniffFileKind(file.path, file.originalname);
      if (!kind) throw BadRequest('This is not a valid Excel or CSV file. Open it in Excel, save it as .xlsx and try again.');
      ok(res, { type: 'table', ...(await readTables(file.path, kind)) });
      return;
    }
    const kind = await sniffKbFile(file.path, file.originalname);
    if (!kind) throw BadRequest('The file could not be read, or its content does not match its name');
    const text = await extractText(kind, file.path).catch(() => { throw BadRequest('The text in this file could not be read'); });
    ok(res, { type: 'answers', ...(await findAnswers(req.auth!.orgId, text)) });
  } finally { await safeUnlink(file.path); }
}));
trainedAnswersRouter.post('/read/text', authorize('knowledge:manage'), validate({ body: z.union([z.object({ text: z.string().trim().min(20, 'Paste a little more text').max(200_000) }), z.object({ url: z.string().url().max(2000) })]) }), h(async (req, res) => {
  const text = 'url' in req.body ? (await fetchUrlText(req.body.url)).text : req.body.text;
  ok(res, { type: 'answers', ...(await findAnswers(req.auth!.orgId, text)) });
}));

trainedAnswersRouter.post('/', authorize('knowledge:manage'), validate({ body: qaBody.extend({ source: z.enum(['manual', 'conversation']).default('manual') }) }), h(async (req, res) => {
  const { source, ...input } = req.body;
  const t = await svc.createTrained(req.auth!.orgId, req.auth!.userId, input, source);
  await audit(req, 'trained_answer.created', 'trained_answer', String(t!._id));
  created(res, t);
}));
trainedAnswersRouter.post('/bulk', authorize('knowledge:manage'), validate({ body: z.object({ items: z.array(z.object({ ...base, question: z.string().max(500), answer: z.string().max(4000) })).min(1).max(500), mode: z.enum(['exact', 'ai']).optional(), channels: channels.optional() }) }), h(async (req, res) => {
  const r = await svc.bulkTrained(req.auth!.orgId, req.auth!.userId, req.body.items, { mode: req.body.mode, channels: req.body.channels });
  await audit(req, 'trained_answer.bulk', 'trained_answer', undefined, r);
  ok(res, r);
}));
trainedAnswersRouter.post('/embed', authorize('knowledge:manage'), h(async (req, res) => ok(res, await svc.embedMissing(req.auth!.orgId))));

trainedAnswersRouter.post('/generate/variations', authorize('ai:use'), validate({ body: z.object({ question: z.string().trim().min(2).max(500), answer: z.string().max(4000).optional(), existing: z.array(z.string().max(300)).max(30).optional() }) }), h(async (req, res) => {
  ok(res, { variations: await svc.generateVariations(req.auth!.orgId, req.body.question, req.body.answer, req.body.existing) });
}));
trainedAnswersRouter.post('/generate/answer', authorize('ai:use'), validate({ body: z.object({ question: z.string().trim().min(2).max(500) }) }), h(async (req, res) => {
  ok(res, await svc.generateAnswer(req.auth!.orgId, req.body.question));
}));
trainedAnswersRouter.post('/test', authorize('ai:use'), validate({ body: z.object({ text: z.string().trim().min(1).max(2000), channel: z.enum(['whatsapp', 'email']).default('whatsapp') }) }), h(async (req, res) => {
  ok(res, await svc.testMessage(req.auth!.orgId, req.body.text, req.body.channel));
}));

trainedAnswersRouter.get('/suggestions', authorize('ai:use'), validate({ query: z.object({ status: z.enum(['pending', 'accepted', 'dismissed']).optional(), kind: z.enum(['frequent', 'unanswered']).optional() }) }), h(async (req, res) => {
  ok(res, await svc.listSuggestions(req.auth!.orgId, req.vquery));
}));
trainedAnswersRouter.post('/suggestions/scan', authorize('knowledge:manage'), h(async (req, res) => ok(res, await svc.requestScan(req.auth!.orgId))));
trainedAnswersRouter.post('/suggestions/:id/accept', authorize('knowledge:manage'), validate({ params: idParam, body: qaBody.partial() }), h(async (req, res) => {
  const t = await svc.acceptSuggestion(req.auth!.orgId, req.params.id as string, req.auth!.userId, req.body);
  await audit(req, 'trained_answer.created', 'trained_answer', String(t!._id), { fromSuggestion: req.params.id });
  created(res, t);
}));
trainedAnswersRouter.post('/suggestions/:id/dismiss', authorize('knowledge:manage'), validate({ params: idParam }), h(async (req, res) => {
  await svc.dismissSuggestion(req.auth!.orgId, req.params.id as string);
  ok(res, { dismissed: true });
}));

trainedAnswersRouter.patch('/:id', authorize('knowledge:manage'), validate({ params: idParam, body: qaBody.partial() }), h(async (req, res) => {
  ok(res, await svc.updateTrained(req.auth!.orgId, req.params.id as string, req.auth!.userId, req.body));
}));
trainedAnswersRouter.delete('/:id', authorize('knowledge:manage'), validate({ params: idParam }), h(async (req, res) => {
  await svc.deleteTrained(req.auth!.orgId, req.params.id as string);
  await audit(req, 'trained_answer.deleted', 'trained_answer', req.params.id as string);
  ok(res, { deleted: true });
}));
