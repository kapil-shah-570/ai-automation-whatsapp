import crypto from 'node:crypto';

/** Minimal AWS Signature V4 signer (used for the SESv2 REST API, avoiding the heavy AWS SDK). */
export const signAws = (opts: { method: string; url: string; region: string; service: string; accessKeyId: string; secretAccessKey: string; body?: string; headers?: Record<string, string> }) => {
  const u = new URL(opts.url);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = amzDate.slice(0, 8);
  const body = opts.body ?? '';
  const payloadHash = crypto.createHash('sha256').update(body).digest('hex');
  const headers: Record<string, string> = { host: u.host, 'x-amz-date': amzDate, 'x-amz-content-sha256': payloadHash, ...(opts.headers ?? {}) };
  const signed = Object.keys(headers).map((h) => h.toLowerCase()).sort();
  const canonicalHeaders = signed.map((h) => `${h}:${String(headers[Object.keys(headers).find((k) => k.toLowerCase() === h)!]).trim()}\n`).join('');
  const query = [...u.searchParams.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const canonical = [opts.method, u.pathname || '/', query, canonicalHeaders, signed.join(';'), payloadHash].join('\n');
  const scope = `${date}/${opts.region}/${opts.service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, crypto.createHash('sha256').update(canonical).digest('hex')].join('\n');
  const hmac = (k: Buffer | string, d: string) => crypto.createHmac('sha256', k).update(d).digest();
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${opts.secretAccessKey}`, date), opts.region), opts.service), 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(toSign).digest('hex');
  return { ...headers, Authorization: `AWS4-HMAC-SHA256 Credential=${opts.accessKeyId}/${scope}, SignedHeaders=${signed.join(';')}, Signature=${signature}` };
};
