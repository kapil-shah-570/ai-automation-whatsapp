import crypto from 'node:crypto';
import { env } from '../../config/env';

const key = Buffer.from(env.ENCRYPTION_KEY, 'hex');

/** AES-256-GCM. Output: iv.tag.ciphertext (base64 parts). */
export const encrypt = (plain: string): string => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString('base64'), tag.toString('base64'), enc.toString('base64')].join('.');
};

export const decrypt = (payload: string): string => {
  const [ivB, tagB, dataB] = payload.split('.');
  if (!ivB || !tagB || !dataB) throw new Error('Malformed encrypted payload');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataB, 'base64')), decipher.final()]).toString('utf8');
};

export const encryptJson = (obj: unknown) => encrypt(JSON.stringify(obj));
export const decryptJson = <T = Record<string, unknown>>(payload: string): T => JSON.parse(decrypt(payload)) as T;

/** Like decryptJson, but undefined when the value was saved with another ENCRYPTION_KEY (or is damaged). */
export const tryDecryptJson = <T = Record<string, unknown>>(payload?: string | null): T | undefined => {
  if (!payload) return undefined;
  try { return decryptJson<T>(payload); } catch { return undefined; }
};

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
export const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

export const timingSafeEqualStr = (a: string, b: string) => {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
};

/** Mask a secret for display: "sk-...abcd" */
export const maskSecret = (v?: string | null) => (!v ? '' : v.length <= 8 ? '••••' : `${v.slice(0, 3)}••••${v.slice(-4)}`);
