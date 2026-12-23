import fs from 'node:fs';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { BadRequest, NotFound } from '../../common/errors';
import { paginationSchema, pageMeta, toSkip } from '../../common/utils/pagination';
import { uploader, safeUnlink, assertInsideUploads } from '../../storage/local-storage';
import { enqueue, QUEUES } from '../../queue/queues';
import { audit } from '../audit-logs/audit-logs.service';
import { CustomerImportModel } from './import.model';
import { IMPORTABLE_FIELDS, countRows, readPreview, sniffFileKind, suggestMapping } from './import.parser';
import { CustomFieldModel } from '../crm/custom-field.model';

export const importsRouter = Router();
importsRouter.use(authenticate, authorize('imports:manage'));
const idP = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) });
const upload = uploader('imports', ['csv', 'xlsx', 'txt']);

importsRouter.get('/fields', h(async (req, res) => {
  const custom = await CustomFieldModel.find({ organizationId: req.auth!.orgId }).select('key label').lean();
  ok(res, { standard: IMPORTABLE_FIELDS, custom: custom.map((c) => ({ key: c.key, label: c.label })) });
}));

importsRouter.post('/upload', upload.single('file'), h(async (req, res) => {
  const file = req.file;
  if (!file) throw BadRequest('No file uploaded (field name: file)');
  const kind = await sniffFileKind(file.path, file.originalname);
  if (!kind) { await safeUnlink(file.path); throw BadRequest('File content is not a valid CSV or XLSX spreadsheet'); }
  try {
    const { headers, rows } = await readPreview(file.path, kind);
    if (!headers.length) throw BadRequest('The file has no header row');
    const totalRows = await countRows(file.path, kind);
    const imp = await CustomerImportModel.create({
      organizationId: req.auth!.orgId, createdBy: req.auth!.userId, fileName: file.originalname.slice(0, 200), filePath: file.path,
      fileKind: kind, fileSize: file.size, headers, preview: rows, suggestedMapping: suggestMapping(headers), totalRows,
    });
    await audit(req, 'import.uploaded', 'import', String(imp._id), { fileName: imp.fileName, totalRows });
    const { filePath: _fp, ...safe } = imp.toObject(); // never expose server paths
    created(res, safe);
  } catch (err) {
    await safeUnlink(file.path);
    throw err;
  }
}));

const startSchema = z.object({
  mapping: z.record(z.string(), z.string().refine((t) => t === 'ignore' || IMPORTABLE_FIELDS.includes(t) || (/^custom:[A-Za-z0-9_]{1,50}$/.test(t) && !['__proto__', 'constructor', 'prototype'].includes(t.slice(7))), 'Invalid target field')),
  options: z.object({
    duplicateStrategy: z.enum(['skip', 'update']).default('skip'),
    defaultCountry: z.string().length(2).optional(),
    tags: z.array(z.string().trim().min(1).max(50)).max(20).default([]),
    source: z.string().max(80).optional(),
    consentWhatsapp: z.enum(['unknown', 'opted_in']).default('unknown'),
    consentEmail: z.enum(['unknown', 'opted_in']).default('unknown'),
    /** Admin attests that opt-in consent was collected for the contacts in this file. */
    consentConfirmed: z.boolean().default(false),
  }),
});

importsRouter.post('/:id/start', validate({ params: idP, body: startSchema }), h(async (req, res) => {
  const imp = await CustomerImportModel.findOne({ _id: req.params.id, organizationId: req.auth!.orgId });
  if (!imp) throw NotFound('Import');
  if (imp.status !== 'uploaded') throw BadRequest(`Import is already ${imp.status}`);
  const targets = Object.values(req.body.mapping as Record<string, string>).filter((t) => t !== 'ignore');
  if (!targets.some((t) => ['phone', 'email'].includes(t))) throw BadRequest('Map at least one column to phone or email');
  const dupTargets = targets.filter((t, i) => targets.indexOf(t) !== i);
  if (dupTargets.length) throw BadRequest(`Each field can be mapped once: ${[...new Set(dupTargets)].join(', ')}`);
  const unknownCols = Object.keys(req.body.mapping).filter((c) => !imp.headers.includes(c));
  if (unknownCols.length) throw BadRequest(`Unknown columns: ${unknownCols.join(', ')}`);
  const { options } = req.body;
  if ((options.consentWhatsapp === 'opted_in' || options.consentEmail === 'opted_in') && !options.consentConfirmed) {
    throw BadRequest('Confirm that opt-in consent was collected before marking imported contacts as opted in');
  }
  imp.set({ mapping: req.body.mapping, options: { ...options, defaultCountry: options.defaultCountry?.toUpperCase() }, status: 'queued' });
  await imp.save();
  await enqueue(QUEUES.imports, 'process', { importId: String(imp._id), organizationId: req.auth!.orgId }, { idempotencyKey: `import-${imp._id}` });
  await audit(req, 'import.started', 'import', String(imp._id), { options });
  const { filePath: _fp, ...safe } = imp.toObject();
  ok(res, safe);
}));

importsRouter.post('/:id/cancel', validate({ params: idP }), h(async (req, res) => {
  const imp = await CustomerImportModel.findOne({ _id: req.params.id, organizationId: req.auth!.orgId }).select('+filePath');
  if (!imp) throw NotFound('Import');
  if (imp.status === 'uploaded' || imp.status === 'queued') {
    imp.status = 'cancelled';
    imp.completedAt = new Date();
    await imp.save();
  } else if (imp.status === 'processing') {
    imp.status = 'cancelling'; // worker checks between chunks
    await imp.save();
  } else throw BadRequest(`Cannot cancel an import that is ${imp.status}`);
  await audit(req, 'import.cancelled', 'import', String(imp._id));
  ok(res, { status: imp.status });
}));

importsRouter.get('/', validate({ query: paginationSchema }), h(async (req, res) => {
  const q = req.vquery;
  const filter = { organizationId: req.auth!.orgId };
  const [items, total] = await Promise.all([
    CustomerImportModel.find(filter).select('-preview').sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('createdBy', 'fullName').lean({ flattenMaps: true }),
    CustomerImportModel.countDocuments(filter),
  ]);
  ok(res, items, pageMeta(q, total));
}));

importsRouter.get('/:id', validate({ params: idP }), h(async (req, res) => {
  const imp = await CustomerImportModel.findOne({ _id: req.params.id, organizationId: req.auth!.orgId }).select('+errors').populate('createdBy', 'fullName').lean({ flattenMaps: true });
  if (!imp) throw NotFound('Import');
  ok(res, { ...imp, errors: (imp.errors ?? []).slice(0, 200) });
}));

importsRouter.get('/:id/errors.csv', validate({ params: idP }), h(async (req, res) => {
  const imp = await CustomerImportModel.findOne({ _id: req.params.id, organizationId: req.auth!.orgId }).select('+errorReportPath').lean();
  if (!imp?.errorReportPath) throw NotFound('Error report');
  const p = assertInsideUploads(imp.errorReportPath);
  if (!fs.existsSync(p)) throw NotFound('Error report');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="import-${imp._id}-errors.csv"`);
  fs.createReadStream(p).pipe(res);
}));
