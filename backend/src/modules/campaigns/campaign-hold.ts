import { CampaignModel } from './campaign.model';

/**
 * True when a queued message belongs to a paused campaign. Send workers then leave it queued (nothing goes out)
 * and resuming the campaign releases it again. Without this, pausing only stopped new batches while every
 * already-queued message still went out.
 */
export const heldByCampaign = async (campaignId?: unknown) => {
  if (!campaignId) return false;
  const c = await CampaignModel.findById(campaignId).select('status').lean();
  return c?.status === 'paused';
};
