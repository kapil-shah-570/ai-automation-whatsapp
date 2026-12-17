import type { CampaignStatus } from '@/types/api';
export const CAMPAIGN_STATUS_LIST: CampaignStatus[] = ['draft', 'pending_approval', 'changes_requested', 'rejected', 'scheduled', 'running', 'paused', 'completed', 'cancelled', 'failed'];
export const EDITABLE_STATUSES: CampaignStatus[] = ['draft', 'changes_requested', 'rejected'];
