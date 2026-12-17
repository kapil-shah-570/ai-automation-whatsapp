import fs from 'node:fs';
import dns from 'node:dns/promises';
import net from 'node:net';
import JSZip from 'jszip';
import { BadRequest } from '../../common/errors';

export type KbFileKind = 'pdf' | 'docx' | 'txt' | 'md' | 'html' | 'csv';

/** Magic-byte check: the extension must match the content. */
export const sniffKbFile = async (filePath: string, originalName: string): Promise<KbFileKind | null> => {
  const ext = originalName.toLowerCase().split('.').pop() ?? '';
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(4096);
    const { bytesRead } = await fh.read(buf, 0, 4096, 0);
    const head = buf.subarray(0, bytesRead);
    if (ext === 'pdf') return head.subarray(0, 5).toString() === '%PDF-' ? 'pdf' : null;
    if (ext === 'docx') return head[0] === 0x50 && head[1] === 0x4b ? 'docx' : null;
    if (['txt', 'md', 'html', 'htm', 'csv'].includes(ext)) {
      if (head.includes(0)) return null; // binary masquerading as text
      return ext === 'htm' ? 'html' : (ext as KbFileKind);
    }
    return null;
  } finally { await fh.close(); }
};

const decodeEntities = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
export const htmlToPlain = (html: string) => decodeEntities(
  html.replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h[1-6]|li|tr|section|article)>/gi, '\n').replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' '),
).replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();

const docxToText = async (buf: Buffer) => {
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw BadRequest('Not a valid .docx document');
  return decodeEntities(xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
};

const pdfToText = async (buf: Buffer) => {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return String(text).replace(/[ \t]+/g, ' ').trim();
};

export const extractText = async (kind: KbFileKind, filePath: string) => extractTextFromBuffer(kind, await fs.promises.readFile(filePath));

export const extractTextFromBuffer = async (kind: KbFileKind, buf: Buffer) => {
  switch (kind) {
    case 'pdf': return pdfToText(buf);
    case 'docx': return docxToText(buf);
    case 'html': return htmlToPlain(buf.toString('utf8'));
    default: return buf.toString('utf8').trim();
  }
};

// ---------- SSRF-safe URL fetching ----------
const isPrivateIp = (ip: string) => {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
};

export const assertPublicUrl = async (raw: string, allowPrivate = false) => {
  let u: URL;
  try { u = new URL(raw); } catch { throw BadRequest('Invalid URL'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw BadRequest('Only http(s) URLs are allowed');
  if (u.username || u.password) throw BadRequest('URLs with credentials are not allowed');
  if (allowPrivate) return u;
  const addrs = net.isIP(u.hostname) ? [{ address: u.hostname }] : await dns.lookup(u.hostname, { all: true }).catch(() => { throw BadRequest('Host could not be resolved'); });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw BadRequest('URL resolves to a private or reserved address');
  return u;
};

/** Fetches a public web page as text (max 2 MB, 3 redirects, each hop re-validated). */
export const fetchUrlText = async (url: string, opts: { allowPrivate?: boolean } = {}) => {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicUrl(current, opts.allowPrivate);
    const res = await fetch(current, { redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'ABA-KnowledgeBot/1.0', Accept: 'text/html,text/plain;q=0.9' } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { current = new URL(res.headers.get('location')!, current).toString(); continue; }
    if (!res.ok) throw BadRequest(`URL returned HTTP ${res.status}`);
    const type = res.headers.get('content-type') ?? '';
    if (!/text\/(html|plain|markdown)|application\/xhtml/.test(type)) throw BadRequest(`Unsupported content type: ${type || 'unknown'}`);
    const reader = res.body!.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 2 * 1024 * 1024) { await reader.cancel(); throw BadRequest('Page is larger than 2 MB'); }
      chunks.push(value);
    }
    const body = Buffer.concat(chunks).toString('utf8');
    const title = body.match(/<title[^>]*>([^<]{1,200})<\/title>/i)?.[1]?.trim();
    return { text: type.includes('html') ? htmlToPlain(body) : body, title: title ? decodeEntities(title) : undefined, finalUrl: current };
  }
  throw BadRequest('Too many redirects');
};

/** Paragraph-aware chunking with overlap. */
export const chunkText = (text: string, size = 1000, overlap = 150): string[] => {
  const clean = text.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return [];
  const paras = clean.split(/\n\n+/);
  const chunks: string[] = [];
  let cur = '';
  const push = () => { if (cur.trim()) chunks.push(cur.trim()); };
  for (const p of paras) {
    if (p.length > size) {
      // split long paragraphs on sentence boundaries
      for (const s of p.split(/(?<=[.!?])\s+/)) {
        if ((cur + ' ' + s).length > size) { push(); cur = cur.slice(-overlap) + ' ' + s; } else cur = cur ? `${cur} ${s}` : s;
        while (cur.length > size * 1.5) { chunks.push(cur.slice(0, size)); cur = cur.slice(size - overlap); }
      }
    } else if ((cur + '\n\n' + p).length > size) { push(); cur = cur.slice(-overlap) + '\n\n' + p; } else cur = cur ? `${cur}\n\n${p}` : p;
  }
  push();
  return chunks;
};
