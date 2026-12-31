import crypto from 'node:crypto';
import { Router } from 'express';
import { Schema, model, Types } from 'mongoose';
import { env } from '../../../config/env';
import { BadRequest, NotFound } from '../../../common/errors';
import { asyncHandler as h } from '../../../common/utils/async-handler';

/**
 * Logos uploaded for email footers. Kept in the database (small files) so every server has them and a new deploy never
 * loses them. A logo is never changed or removed: emails already sent keep showing it.
 */
const footerLogoSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
  /** "<hash>-<width>x<height>" */
  key: { type: String, required: true },
  data: { type: Buffer, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });
footerLogoSchema.index({ organizationId: 1, key: 1 }, { unique: true });
export const FooterLogoModel = model('FooterLogo', footerLogoSchema);

export const LOGO_KEY = /^[a-f0-9]{32}-\d{1,4}x\d{1,4}$/;
const MAX_BYTES = 500_000;
const MAX_LOGOS = 100;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Saves a PNG (the page turns any picture into a small one first) and returns its key. */
export const saveLogo = async (orgId: string, base64: string) => {
  const data = Buffer.from(base64, 'base64');
  if (data.length < 33 || !data.subarray(0, 8).equals(PNG)) throw BadRequest('Choose a picture file (PNG or JPG) for the logo.');
  if (data.length > MAX_BYTES) throw BadRequest('This logo is too large. Choose a smaller picture.');
  const [w, hgt] = [data.readUInt32BE(16), data.readUInt32BE(20)];
  if (!w || !hgt || w > 2000 || hgt > 2000) throw BadRequest('This logo is too large. Choose a smaller picture.');
  const key = `${crypto.createHash('sha256').update(data).digest('hex').slice(0, 32)}-${w}x${hgt}`;
  if (await FooterLogoModel.exists({ organizationId: orgId, key })) return key;
  if ((await FooterLogoModel.countDocuments({ organizationId: orgId })) >= MAX_LOGOS) throw BadRequest('Too many logos were uploaded for this account.');
  await FooterLogoModel.updateOne({ organizationId: orgId, key }, { $setOnInsert: { data } }, { upsert: true });
  return key;
};

/** Public address and display size (fits in 140 x 90) of an uploaded logo. */
export const logoFromKey = (orgId: string, key: string) => {
  if (!LOGO_KEY.test(key)) return undefined;
  const [w, hgt] = key.split('-')[1]!.split('x').map(Number) as [number, number];
  const scale = Math.min(1, 140 / w, 90 / hgt);
  return { url: `${env.API_PUBLIC_URL.replace(/\/+$/, '')}/api/v1/public/email-logo/${orgId}/${key}.png`, width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(hgt * scale)) };
};

/** Mounted under /public. No per-person limit: Gmail loads the pictures of all its users from a few addresses. */
export const publicLogoRouter = Router();
publicLogoRouter.get('/email-logo/:orgId/:file', h(async (req, res) => {
  const { orgId, file } = req.params as { orgId: string; file: string };
  const key = file.replace(/\.png$/, '');
  const doc = Types.ObjectId.isValid(orgId) && LOGO_KEY.test(key) ? await FooterLogoModel.findOne({ organizationId: orgId, key }).select('data') : null;
  if (!doc) throw NotFound('Logo');
  // Mail programs and the preview show it from other addresses.
  res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin' }).send(doc.data);
}));
