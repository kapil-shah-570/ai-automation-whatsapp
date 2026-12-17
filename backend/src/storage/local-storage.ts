import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env';
import { BadRequest } from '../common/errors';

export const UPLOAD_ROOT = path.resolve(process.cwd(), env.UPLOAD_DIR);

/** Org-scoped directory under the upload root. */
export const orgDir = (orgId: string, area: string) => {
  if (!/^[a-f0-9]{24}$/.test(orgId) || !/^[a-z-]+$/.test(area)) throw new Error('Invalid storage path');
  const dir = path.join(UPLOAD_ROOT, area, orgId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

/** Ensures a stored path is inside the upload root (prevents path traversal). */
export const assertInsideUploads = (p: string) => {
  const resolved = path.resolve(p);
  if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) throw BadRequest('Invalid file path');
  return resolved;
};

/**
 * Multer disk storage with random file names, size limits and an extension allow-list.
 * Content is additionally verified by magic-byte sniffing in the consuming module.
 */
export const uploader = (area: string, allowedExt: string[], maxMb = env.MAX_UPLOAD_MB) =>
  multer({
    storage: multer.diskStorage({
      destination: (req, _file, cb) => cb(null, orgDir(req.auth!.orgId, area)),
      filename: (_req, file, cb) => cb(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().slice(1);
      if (!allowedExt.includes(ext)) return cb(BadRequest(`Unsupported file type .${ext}. Allowed: ${allowedExt.join(', ')}`));
      cb(null, true);
    },
  });

export const safeUnlink = async (p?: string | null) => {
  if (!p) return;
  try { await fs.promises.unlink(assertInsideUploads(p)); } catch { /* ignore */ }
};
