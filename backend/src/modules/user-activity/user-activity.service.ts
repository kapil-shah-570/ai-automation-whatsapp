import type { Request, Response } from 'express';
import { apiCatalog } from '../../config/api-catalog';
import { logger } from '../../common/logger';
import { UserActivityModel } from './user-activity.model';

const API = '/api/v1';
const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Calls the app makes by itself while someone types or reads: not something the person did. */
const BACKGROUND = [
  /^\/user-activity\//, /^\/messaging\/(format|html-to-text)$/, /^\/campaigns\/(audience-preview|estimate)$/,
  /^\/segments\/preview$/, /^\/social\/validate$/, /^\/conversations\/[^/]+\/read$/,
];
/** Successful calls that already show in the person's timeline as a message or a contact entry. */
const ALREADY_SHOWN = [
  ['POST', /^\/conversations\/[^/]+\/messages$/], ['POST', /^\/customers$/],
  ['POST', /^\/customers\/[^/]+\/notes$/],
] as const;

/** Readable names come from the API catalog, e.g. PATCH /tasks/:id → "Update task". */
const names = apiCatalog
  .filter(([m]) => WRITES.has(m.toUpperCase()))
  .map(([m, p, , summary]) => ({
    method: m.toUpperCase(),
    fixed: !/[:{]/.test(p),
    rx: new RegExp(`^${p.replace(/\{[^}]+\}|:[^/]+/g, '[^/]+')}$`),
    summary,
  }))
  .sort((a, b) => Number(b.fixed) - Number(a.fixed));

const VERBS: Record<string, string> = { POST: 'Submitted', PUT: 'Saved', PATCH: 'Changed', DELETE: 'Deleted' };
const words = (path: string) => path.split('/').filter((s) => s && !/^[a-f0-9]{24}$/i.test(s)).join(' ').replace(/[-_]+/g, ' ');

export const describeRequest = (method: string, path: string) =>
  names.find((n) => n.method === method && n.rx.test(path))?.summary ?? `${VERBS[method] ?? method} ${words(path)}`.trim();

const save = (doc: Record<string, unknown>) => {
  void UserActivityModel.create(doc).catch((err) => logger.warn({ err }, 'Could not record user activity'));
};

/**
 * Records every change a signed-in person makes or tries to make, once the response is sent.
 * Changes with their own audit entry are left to the audit log, so nothing is listed twice.
 */
export const trackRequest = (req: Request, res: Response) => {
  if (!WRITES.has(req.method) || req.tracked) return;
  req.tracked = true;
  const url = req.originalUrl.split('?')[0]!.replace(/\/+$/, '');
  if (!url.startsWith(`${API}/`)) return;
  const path = url.slice(API.length);
  if (BACKGROUND.some((rx) => rx.test(path))) return;
  res.once('finish', () => {
    const failed = res.statusCode >= 400;
    if (!failed && (req.audited || ALREADY_SHOWN.some(([m, rx]) => m === req.method && rx.test(path)))) return;
    const { orgId, userId } = req.auth!;
    save({ organizationId: orgId, userId, kind: 'action', title: describeRequest(req.method, path).slice(0, 200), method: req.method, path: path.slice(0, 300), status: res.statusCode, failed, ip: req.ip, requestId: req.requestId });
  });
};

/** A page the person opened in the app. */
export const recordPage = (req: Request, path: string) => {
  const { orgId, userId } = req.auth!;
  save({ organizationId: orgId, userId, kind: 'page', title: `Opened ${words(path) || 'home'}`.slice(0, 200), path, ip: req.ip });
};
