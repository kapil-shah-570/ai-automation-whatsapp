import { CampaignModel } from './campaign.model';
import { MessageModel } from '../conversations/message.model';

/**
 * Whether a queued message must not go out now. Checked by the send workers for every message:
 * - paused: it stays queued, and resuming the campaign releases it again.
 * - cancelled: the campaign was cancelled or deleted. Messages made while that happened were not in the list that got
 *   cancelled, and used to go out anyway.
 */
export const campaignStop = async (campaignId?: unknown): Promise<'paused' | 'cancelled' | null> => {
  if (!campaignId) return null;
  const c = await CampaignModel.findById(campaignId).select('status').lean();
  if (!c || c.status === 'cancelled') return 'cancelled';
  return c.status === 'paused' ? 'paused' : null;
};

export const cancelQueued = (messageId: unknown) =>
  MessageModel.updateOne({ _id: messageId, status: 'queued' }, { status: 'cancelled', $push: { statusHistory: { status: 'cancelled', at: new Date() } } } as never);
