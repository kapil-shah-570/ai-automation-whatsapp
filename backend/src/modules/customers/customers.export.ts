import type { Response } from 'express';
import { CustomerModel } from './customer.model';
import { buildCustomerFilter } from './customer-filter';
import { resolveSegmentRules } from './customers.service';
import type { ListCustomersQuery } from './customers.validators';

const COLUMNS = ['fullName', 'phone', 'email', 'emailCheck.status', 'emailCheck.reason', 'companyName', 'country', 'category', 'tags', 'source', 'leadStatus', 'consent.whatsapp.status', 'consent.email.status', 'preferredLanguage', 'createdAt', 'lastActivityAt'];

/** RFC 4180 escaping + formula-injection protection for spreadsheet apps. */
export const csvCell = (v: unknown) => {
  if (v === undefined || v === null) return '';
  let s = v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const get = (o: Record<string, unknown>, path: string) => path.split('.').reduce<unknown>((a, k) => (a && typeof a === 'object' ? (a as Record<string, unknown>)[k] : undefined), o);

/** Streams a CSV export using a cursor so large exports don't load into memory. */
export const streamCustomersCsv = async (orgId: string, q: ListCustomersQuery, res: Response) => {
  const filter = buildCustomerFilter(orgId, q, await resolveSegmentRules(orgId, q.segmentId));
  const sample = await CustomerModel.find(filter).select('customFields').limit(500).lean({ flattenMaps: true });
  const customKeys = [...new Set(sample.flatMap((c) => Object.keys((c.customFields as Record<string, unknown>) ?? {})))].sort();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="customers-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.write('﻿' + [...COLUMNS, ...customKeys.map((k) => `custom:${k}`)].join(',') + '\n');
  const cursor = CustomerModel.find(filter).sort({ createdAt: -1 }).lean({ flattenMaps: true }).cursor();
  for await (const c of cursor) {
    const row = [...COLUMNS.map((col) => csvCell(get(c as Record<string, unknown>, col))), ...customKeys.map((k) => csvCell((c.customFields as Record<string, unknown>)?.[k]))];
    if (!res.write(row.join(',') + '\n')) await new Promise((r) => res.once('drain', r));
  }
  res.end();
};
