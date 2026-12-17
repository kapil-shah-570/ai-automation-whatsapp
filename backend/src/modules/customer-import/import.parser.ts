import fs from 'node:fs';
import { parse } from 'csv-parse';
import ExcelJS from 'exceljs';

export type FileKind = 'csv' | 'xlsx';
/** XLSX files up to this size are parsed in memory (reliable); larger ones are streamed. */
const XLSX_IN_MEMORY_MAX_BYTES = 10 * 1024 * 1024;

/** Detects file type from magic bytes (not the client-supplied mimetype). */
export const sniffFileKind = async (filePath: string, originalName: string): Promise<FileKind | null> => {
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(8);
    await fh.read(buf, 0, 8, 0);
    const isZip = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
    const ext = originalName.toLowerCase().split('.').pop();
    if (isZip && ext === 'xlsx') return 'xlsx';
    if (!isZip && (ext === 'csv' || ext === 'txt')) {
      // reject binary content masquerading as CSV
      const sample = Buffer.alloc(4096);
      const { bytesRead } = await fh.read(sample, 0, 4096, 0);
      if (sample.subarray(0, bytesRead).includes(0)) return null;
      return 'csv';
    }
    return null;
  } finally {
    await fh.close();
  }
};

const cellToString = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('text' in o) return String(o.text ?? '');
    if ('result' in o) return cellToString(o.result);
    if ('richText' in o && Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((r) => r.text).join('');
    if ('hyperlink' in o) return String(o.hyperlink);
    return '';
  }
  return String(v).trim();
};

/** Streams rows as header->value objects. First non-empty row is the header row. */
export async function* streamRows(filePath: string, kind: FileKind): AsyncGenerator<{ rowNumber: number; data: Record<string, string> }> {
  let headers: string[] | null = null;
  const dedupeHeaders = (h: string[]) => {
    const seen = new Map<string, number>();
    return h.map((x, i) => {
      const base = x.trim() || `Column ${i + 1}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return n ? `${base} (${n + 1})` : base;
    });
  };
  if (kind === 'csv') {
    const parser = fs.createReadStream(filePath).pipe(parse({ bom: true, relax_column_count: true, skip_empty_lines: true, trim: true }));
    let n = 0;
    for await (const rec of parser as AsyncIterable<string[]>) {
      n++;
      if (!headers) { headers = dedupeHeaders(rec); continue; }
      const data: Record<string, string> = {};
      headers.forEach((h, i) => { data[h] = rec[i] ?? ''; });
      yield { rowNumber: n, data };
    }
    return;
  }
  const emit = function* (rowNumber: number, raw: unknown[]) {
    const values = raw.slice(1).map(cellToString);
    if (values.every((v) => !v)) return;
    if (!headers) { headers = dedupeHeaders(values); return; }
    const data: Record<string, string> = {};
    headers.forEach((h, i) => { data[h] = values[i] ?? ''; });
    yield { rowNumber, data };
  };
  const size = (await fs.promises.stat(filePath)).size;
  if (size <= XLSX_IN_MEMORY_MAX_BYTES) {
    // exceljs' streaming reader silently drops rows when worksheets precede sharedStrings/workbook.xml
    // in the zip (entry order varies by writer). The in-memory reader is order-independent.
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(filePath);
    const ws = wb.worksheets[0];
    if (!ws) return;
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      yield* emit(row.number, row.values as unknown[]);
    }
    return;
  }
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, { worksheets: 'emit', sharedStrings: 'cache', hyperlinks: 'ignore', styles: 'ignore' });
  // exceljs bug: if worksheets precede xl/workbook.xml, `model` is undefined when a sheet is parsed. Seed it; _parseWorkbook overwrites it.
  (reader as unknown as { model?: unknown }).model ??= { sheets: [] };
  for await (const ws of reader) {
    for await (const row of ws as AsyncIterable<ExcelJS.Row>) yield* emit(row.number, row.values as unknown[]);
    break; // first worksheet only
  }
}

export const readPreview = async (filePath: string, kind: FileKind, limit = 20) => {
  const rows: Record<string, string>[] = [];
  let headers: string[] = [];
  for await (const r of streamRows(filePath, kind)) {
    if (!headers.length) headers = Object.keys(r.data);
    rows.push(r.data);
    if (rows.length >= limit) break;
  }
  return { headers, rows };
};

export const countRows = async (filePath: string, kind: FileKind) => {
  let n = 0;
  for await (const _ of streamRows(filePath, kind)) n++;  
  return n;
};

const SYNONYMS: Record<string, string[]> = {
  fullName: ['name', 'full name', 'fullname', 'customer name', 'contact name', 'client name'],
  firstName: ['first name', 'firstname', 'given name'],
  lastName: ['last name', 'lastname', 'surname', 'family name'],
  phone: ['phone', 'phone number', 'mobile', 'mobile number', 'cell', 'whatsapp', 'whatsapp number', 'contact number', 'tel', 'telephone'],
  email: ['email', 'e-mail', 'email address', 'mail'],
  companyName: ['company', 'company name', 'organization', 'organisation', 'business', 'business name'],
  country: ['country', 'country code'],
  'address.city': ['city', 'town'],
  'address.line1': ['address', 'street', 'address line 1'],
  'address.state': ['state', 'province', 'region'],
  'address.postalCode': ['zip', 'postal code', 'postcode', 'zip code'],
  category: ['category', 'type', 'segment', 'customer type'],
  tags: ['tags', 'labels', 'tag'],
  source: ['source', 'lead source', 'channel'],
  leadStatus: ['status', 'lead status', 'stage'],
  preferredLanguage: ['language', 'preferred language', 'lang'],
  notes: ['notes', 'note', 'comments', 'remarks'],
};

const normHeader = (s: string) => s.toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();

export const suggestMapping = (headers: string[]) => {
  const used = new Set<string>();
  const out: Record<string, string> = {};
  for (const h of headers) {
    const field = Object.entries(SYNONYMS).find(([f, syn]) => !used.has(f) && syn.some((x) => normHeader(x) === normHeader(h)))?.[0];
    if (field) { out[h] = field; used.add(field); }
    else out[h] = 'ignore';
  }
  return out;
};

export const IMPORTABLE_FIELDS = Object.keys(SYNONYMS);
