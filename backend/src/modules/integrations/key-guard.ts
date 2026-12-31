import { Schema, model } from 'mongoose';
import { env } from '../../config/env';
import { sha256, tryDecryptJson } from '../../common/utils/crypto';
import { AppError } from '../../common/errors';
import { logger } from '../../common/logger';
import { IntegrationModel } from './integration.model';

/*
 * Several servers can share one database (a live site and a developer's computer). Passwords of connections are
 * encrypted with ENCRYPTION_KEY, so all of them need the same one. The database remembers a fingerprint of the key
 * in use; a server with another key does not save connections (nobody else could read them) and leaves the scheduled
 * work that needs them to the servers with the right key.
 */
const ID = 'encryption-key';
const ServerSettingModel = model('ServerSetting', new Schema({ _id: { type: String, required: true }, value: { type: String, required: true } }, { timestamps: true }));

/** Identifies the key without revealing it: a one-way hash of a random 256-bit value. */
export const keyFingerprint = (key = env.ENCRYPTION_KEY) => sha256(`aba-encryption-key:${key.toLowerCase()}`);

let different = false;
/** True when this server's ENCRYPTION_KEY is not the one the saved connections use. */
export const hasDifferentKey = () => different;

/** True on a developer's computer: its app address is localhost. */
const onLocalhost = /^(localhost|127\.|\[::1\])/.test(new URL(env.APP_URL).host);
export const DIFFERENT_KEY = onLocalhost
  ? 'You are using the app on your own computer (localhost), but your connections belong to the live website, which has a different ENCRYPTION_KEY. The saved password is not wrong: do not enter it again here. Open the live website to manage connections, or copy its ENCRYPTION_KEY into backend/.env on this computer and restart the backend.'
  : 'This server has a different ENCRYPTION_KEY than the one your connections were saved with. The saved password is not wrong: do not enter it again. Put the same ENCRYPTION_KEY in the settings (.env) of every server that uses this database, then restart.';

/** Compares this server's key with the database. Runs at every start and before a connection is saved. */
export const checkEncryptionKey = async () => {
  const mine = keyFingerprint();
  let known = (await ServerSettingModel.findById(ID).lean())?.value;
  if (!known) {
    // First time: the key that reads the connections already there is the right one. With none, it is this one.
    const rows = await IntegrationModel.find({ credentials: { $type: 'string' } }).select('+credentials').lean();
    const readable = rows.filter((r) => tryDecryptJson(r.credentials)).length;
    if (readable * 2 >= rows.length) {
      await ServerSettingModel.updateOne({ _id: ID }, { $setOnInsert: { value: mine } }, { upsert: true }).catch((err: { code?: number }) => { if (err.code !== 11000) throw err; });
      known = (await ServerSettingModel.findById(ID).lean())?.value;
    }
  }
  const now = known !== mine;
  if (now && !different) logger.error(`${DIFFERENT_KEY} Until then this server does not check mailboxes and cannot send through connections. If the old key is lost, run "npm run key:use-this" once and enter the passwords again.`);
  different = now;
  return !different;
};

/** Saving with another key would make the connection unreadable for the other servers. */
export const assertSameKey = async () => {
  if (!(await checkEncryptionKey())) throw new AppError(409, 'DIFFERENT_ENCRYPTION_KEY', DIFFERENT_KEY);
};

/** Makes this server's key the right one, for when the old key is lost. */
export const useThisKey = async () => {
  await ServerSettingModel.updateOne({ _id: ID }, { value: keyFingerprint() }, { upsert: true });
  different = false;
  const rows = await IntegrationModel.find({ credentials: { $type: 'string' } }).select('+credentials provider accountKey').lean();
  return { enterAgain: rows.filter((r) => !tryDecryptJson(r.credentials)).map((r) => `${r.provider} (${r.accountKey})`) };
};

/** For scheduled work that needs connections: skipped here while the key is different. */
export const withSameKey = <T>(run: () => Promise<T>) => async () => (hasDifferentKey() ? { skipped: 'different ENCRYPTION_KEY' } : run());
