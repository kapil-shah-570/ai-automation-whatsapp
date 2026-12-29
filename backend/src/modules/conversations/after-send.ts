import { logger } from '../../common/logger';

const RETRY_MS = [250, 1_000, 3_000, 5_000];

/**
 * Saves that a message went out. The provider already has it, so a short database problem must not end in an error:
 * the job would run again and the customer would get the message twice.
 */
export const saveSent = async (msg: { _id: unknown; save: () => Promise<unknown> }) => {
  for (let i = 0; ; i++) {
    try { await msg.save(); return true; } catch (err) {
      const wait = RETRY_MS[i];
      if (wait === undefined) { logger.error({ err, messageId: String(msg._id) }, 'Message was sent, but saving its status failed'); return false; }
      await new Promise((r) => setTimeout(r, wait));
    }
  }
};

/** Timeline, counters and live updates after a send: a problem here is logged and never counts as a failed message. */
export const afterSend = async (messageId: string, steps: () => Promise<unknown>) => {
  try { await steps(); } catch (err) { logger.warn({ err, messageId }, 'Message was sent; a follow-up step failed'); }
};
