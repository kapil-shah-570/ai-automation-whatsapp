import fs from 'node:fs';
import path from 'node:path';
import type { Job } from 'bullmq';
import { startCheck } from '../email/health/contact-check.service';
import { Types } from 'mongoose';
import { CustomerImportModel } from './import.model';
import { streamRows, type FileKind } from './import.parser';
import { CustomerModel, LEAD_STATUSES } from '../customers/customer.model';
import { ActivityModel } from '../customers/activity.model';
import { normalizePhone } from '../../common/utils/phone';
import { normalizeEmail } from '../../common/utils/email';
import { csvCell } from '../customers/customers.export';
import { bus } from '../../events/bus';
import { notify } from '../notifications/notifications.service';
import { logger } from '../../common/logger';

const CHUNK = 500;
const MAX_STORED_ERRORS = 1000;

interface RowError { row: number; field: string; message: string; value?: string }

/** Maps a raw row into a customer document using the user's column mapping. */
export const mapRow = (raw: Record<string, string>, mapping: Record<string, string>, opts: { defaultCountry?: string }) => {
  const doc: Record<string, any> = { address: {}, customFields: {} }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const errors: Omit<RowError, 'row'>[] = [];
  let first = '';
  let last = '';
  for (const [col, target] of Object.entries(mapping)) {
    const v = (raw[col] ?? '').trim();
    if (!target || target === 'ignore' || !v) continue;
    if (target.startsWith('custom:')) doc.customFields[target.slice(7)] = v.slice(0, 2000);
    else if (target.startsWith('address.')) doc.address[target.slice(8)] = v.slice(0, 200);
    else if (target === 'firstName') first = v;
    else if (target === 'lastName') last = v;
    else if (target === 'tags') doc.tags = v.split(/[;,|]/).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 50);
    else doc[target] = v;
  }
  if (!doc.fullName && (first || last)) doc.fullName = `${first} ${last}`.trim();
  if (doc.country) {
    doc.country = String(doc.country).trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(doc.country)) { errors.push({ field: 'country', message: 'Country must be a 2-letter ISO code', value: doc.country }); delete doc.country; }
  }
  if (doc.phone) {
    const p = normalizePhone(doc.phone, doc.country || opts.defaultCountry);
    if (!p) { errors.push({ field: 'phone', message: 'Invalid phone number', value: doc.phone }); delete doc.phone; }
    else doc.phone = p;
  }
  if (doc.email) {
    const e = normalizeEmail(doc.email);
    if (!e) { errors.push({ field: 'email', message: 'Invalid email address', value: doc.email }); delete doc.email; }
    else doc.email = e;
  }
  if (doc.leadStatus) {
    const s = String(doc.leadStatus).toLowerCase().replace(/\s+/g, '_');
    if ((LEAD_STATUSES as readonly string[]).includes(s)) doc.leadStatus = s;
    else { errors.push({ field: 'leadStatus', message: `Unknown lead status (allowed: ${LEAD_STATUSES.join(', ')})`, value: doc.leadStatus }); delete doc.leadStatus; }
  }
  const noName = !doc.fullName;
  if (noName) doc.fullName = doc.email ?? doc.phone ?? '';
  const fatal = !doc.fullName ? 'Row has no name, phone or email' : !doc.phone && !doc.email ? 'Row needs a valid phone or email' : null;
  if (!Object.keys(doc.address).length) delete doc.address;
  if (!Object.keys(doc.customFields).length) delete doc.customFields;
  return { doc, errors, fatal, noName };
};

export const processImport = async (job: Job<{ importId: string; organizationId: string }>) => {
  const imp = await CustomerImportModel.findOne({ _id: job.data.importId, organizationId: job.data.organizationId }).select('+filePath');
  if (!imp) return { skipped: 'import not found' };
  if (['completed', 'cancelled'].includes(imp.status)) return { skipped: imp.status };

  const orgId = String(imp.organizationId);
  const mapping = Object.fromEntries(imp.mapping ?? new Map()) as Record<string, string>;
  const opts = (imp.options ?? {}) as {
    duplicateStrategy?: 'skip' | 'update'; defaultCountry?: string | null; tags?: string[]; source?: string | null;
    consentWhatsapp?: string; consentEmail?: string; consentConfirmed?: boolean | null;
  };
  const now = new Date();
  imp.status = 'processing';
  imp.startedAt ??= now;
  await imp.save();

  const seenPhones = new Set<string>();
  const seenEmails = new Set<string>();
  const createdIds: string[] = [];
  const errors: RowError[] = [];
  const errorRows: string[] = [];
  let processed = 0, created = 0, updated = 0, skipped = 0, errorCount = 0;
  let buffer: { row: number; raw: Record<string, string>; doc: Record<string, any>; noName: boolean }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any

  const recordError = (row: number, raw: Record<string, string>, e: Omit<RowError, 'row'>, countRow = true) => {
    if (errors.length < MAX_STORED_ERRORS) errors.push({ row, ...e });
    if (countRow) { errorCount++; errorRows.push([row, e.field, e.message, ...Object.values(raw)].map(csvCell).join(',')); }
  };

  const flush = async () => {
    if (!buffer.length) return;
    const phones = buffer.map((b) => b.doc.phone).filter(Boolean);
    const emails = buffer.map((b) => b.doc.email).filter(Boolean);
    const existing = await CustomerModel.find({ organizationId: orgId, $or: [{ phone: { $in: phones } }, { email: { $in: emails } }] }).select('phone email').lean();
    const byPhone = new Map(existing.filter((e) => e.phone).map((e) => [e.phone!, e]));
    const byEmail = new Map(existing.filter((e) => e.email).map((e) => [e.email!, e]));
    const inserts: Record<string, unknown>[] = [];
    const ops: Parameters<typeof CustomerModel.bulkWrite>[0] = [];
    const matchedIds: unknown[] = []; // already in Contacts, and also in this file
    const opRows: typeof buffer = []; // the file row behind each update
    for (const b of buffer) {
      const match = (b.doc.phone && byPhone.get(b.doc.phone)) || (b.doc.email && byEmail.get(b.doc.email));
      if (match) {
        matchedIds.push(match._id);
        if (opts.duplicateStrategy === 'update') {
          const { customFields, tags, address, ...rest } = b.doc;
          const set: Record<string, unknown> = { ...rest, lastActivityAt: now };
          // Only what the file really has: no name in the row keeps the saved name, and a city does not erase the street.
          if (b.noName) delete set.fullName;
          for (const [k, v] of Object.entries(address ?? {})) set[`address.${k}`] = v;
          for (const [k, v] of Object.entries(customFields ?? {})) set[`customFields.${k}`] = v;
          // never overwrite an existing opt-out via import
          delete set.consent;
          const newAddress = set.email && set.email !== match.email;
          if (newAddress) set.emailChangedAt = now;
          ops.push({ updateOne: { filter: { _id: match._id, organizationId: orgId }, update: { $set: set, ...(newAddress ? { $unset: { emailCheck: 1 } } : {}), ...(tags?.length || opts.tags?.length ? { $addToSet: { tags: { $each: [...(tags ?? []), ...(opts.tags ?? [])] } } } : {}) } } });
          opRows.push(b);
        } else {
          skipped++;
          recordError(b.row, b.raw, { field: 'duplicate', message: 'Duplicate of existing customer (skipped)', value: b.doc.phone ?? b.doc.email }, false);
        }
      } else {
        const consentAt = { updatedAt: now, source: 'import', note: `Import ${imp._id}` };
        inserts.push({
          ...b.doc,
          organizationId: new Types.ObjectId(orgId),
          tags: [...new Set([...(b.doc.tags ?? []), ...(opts.tags ?? [])])],
          source: b.doc.source ?? opts.source ?? 'import',
          importId: imp._id,
          importIds: [imp._id],
          createdBy: imp.createdBy,
          consent: {
            whatsapp: { status: opts.consentConfirmed ? opts.consentWhatsapp : 'unknown', ...consentAt },
            email: { status: opts.consentConfirmed ? opts.consentEmail : 'unknown', ...consentAt },
            sms: { status: 'unknown' },
          },
          lastActivityAt: now,
        });
      }
    }
    // Whether updated or skipped as a duplicate, the person is in this file: show them under it.
    if (matchedIds.length) await CustomerModel.updateMany({ _id: { $in: matchedIds }, organizationId: orgId }, { $addToSet: { importIds: imp._id } }, { timestamps: false });
    if (ops.length) {
      let failed = 0;
      try {
        await CustomerModel.bulkWrite(ops, { ordered: false });
      } catch (err) {
        // The row's phone belongs to one customer and its email to another: report that row, keep the rest of the file.
        const writeErrors = [(err as { writeErrors?: unknown }).writeErrors ?? []].flat() as { index: number; code: number }[];
        if (!writeErrors.length || writeErrors.some((w) => w.code !== 11000)) throw err;
        for (const w of writeErrors) {
          const b = opRows[w.index]!;
          recordError(b.row, b.raw, { field: 'duplicate', message: 'Phone and email belong to two different customers (skipped)', value: b.doc.phone ?? b.doc.email }, false);
        }
        failed = writeErrors.length;
      }
      updated += ops.length - failed;
      skipped += failed;
    }
    if (inserts.length) {
      try {
        const res = await CustomerModel.insertMany(inserts, { ordered: false, rawResult: false });
        res.forEach((d) => createdIds.push(String(d._id)));
        created += res.length;
      } catch (err: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
        // Race with a concurrent insert: count successful ones, report the rest.
        const ok = (err.insertedDocs ?? []) as { _id: unknown }[];
        ok.forEach((d) => createdIds.push(String(d._id)));
        created += ok.length;
        const failed = inserts.length - ok.length;
        skipped += failed;
        logger.warn({ failed }, 'Some import inserts failed (likely duplicates)');
      }
    }
    buffer = [];
  };

  try {
    for await (const { rowNumber, data } of streamRows(imp.filePath, imp.fileKind as FileKind)) {
      processed++;
      const { doc, errors: rowErrs, fatal, noName } = mapRow(data, mapping, { defaultCountry: opts.defaultCountry ?? undefined });
      if (fatal) { recordError(rowNumber, data, { field: 'row', message: fatal }); }
      else {
        rowErrs.forEach((e) => recordError(rowNumber, data, e, false));
        const dupInFile = (doc.phone && seenPhones.has(doc.phone)) || (doc.email && seenEmails.has(doc.email));
        if (dupInFile) { skipped++; recordError(rowNumber, data, { field: 'duplicate', message: 'Duplicate row within file (skipped)', value: doc.phone ?? doc.email }, false); }
        else {
          if (doc.phone) seenPhones.add(doc.phone);
          if (doc.email) seenEmails.add(doc.email);
          buffer.push({ row: rowNumber, raw: data, doc, noName });
        }
      }
      if (buffer.length >= CHUNK || processed % CHUNK === 0) {
        await flush();
        const fresh = await CustomerImportModel.findById(imp._id).select('status').lean();
        await CustomerImportModel.updateOne({ _id: imp._id }, { processedRows: processed, createdCount: created, updatedCount: updated, skippedCount: skipped, errorCount });
        await job.updateProgress(imp.totalRows ? Math.round((processed / imp.totalRows) * 100) : 0);
        if (fresh?.status === 'cancelling') {
          await CustomerImportModel.updateOne({ _id: imp._id }, { status: 'cancelled', completedAt: new Date() });
          return { cancelled: true, processed };
        }
      }
    }
    await flush();

    let errorReportPath: string | undefined;
    if (errorRows.length) {
      errorReportPath = path.join(path.dirname(imp.filePath), `${imp._id}-errors.csv`);
      const header = ['row', 'field', 'error', ...(imp.headers ?? [])].map(csvCell).join(',');
      await fs.promises.writeFile(errorReportPath, '﻿' + [header, ...errorRows].join('\n'));
    }
    if (createdIds.length) {
      await ActivityModel.insertMany(createdIds.map((customerId) => ({ organizationId: orgId, customerId, type: 'imported', title: `Imported from ${imp.fileName}`, refType: 'import', refId: String(imp._id) })), { ordered: false });
    }
    await CustomerImportModel.updateOne({ _id: imp._id }, {
      status: 'completed', completedAt: new Date(), totalRows: processed, processedRows: processed, createdCount: created, updatedCount: updated, skippedCount: skipped, errorCount, errors, errorReportPath,
    });
    await job.updateProgress(100);
    await startCheck(orgId);
    // Note: importing never messages customers. Automations triggered by this event must check consent/approval.
    bus.emit('customers.imported', { organizationId: orgId, importId: String(imp._id), customerIds: createdIds.slice(0, 10000), createdCount: created });
    await notify({
      organizationId: orgId, userIds: [String(imp.createdBy)], category: 'system', severity: errorCount ? 'warning' : 'success',
      title: `Import finished: ${imp.fileName}`, body: `${created} created, ${updated} updated, ${skipped} skipped, ${errorCount} invalid rows.`, link: `/imports?id=${imp._id}`,
    });
    return { processed, created, updated, skipped, errorCount };
  } catch (err) {
    await CustomerImportModel.updateOne({ _id: imp._id }, { status: 'failed', failureReason: (err as Error).message, processedRows: processed, createdCount: created, updatedCount: updated, errorCount });
    throw err;
  }
};
