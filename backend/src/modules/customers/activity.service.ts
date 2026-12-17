import { ActivityModel, type ACTIVITY_TYPES } from './activity.model';
import { CustomerModel } from './customer.model';
import { logger } from '../../common/logger';

export interface ActivityInput {
  organizationId: string;
  customerId: string;
  type: (typeof ACTIVITY_TYPES)[number];
  title: string;
  body?: string;
  actorId?: string;
  refType?: string;
  refId?: string;
  metadata?: Record<string, unknown>;
}

/** Appends to the customer timeline and bumps lastActivityAt. Never throws. */
export const logActivity = async (a: ActivityInput) => {
  try {
    await ActivityModel.create(a);
    await CustomerModel.updateOne({ _id: a.customerId, organizationId: a.organizationId }, { lastActivityAt: new Date() });
  } catch (err) {
    logger.error({ err, type: a.type }, 'Failed to log activity');
  }
};

export const logActivities = async (items: ActivityInput[]) => {
  if (!items.length) return;
  try {
    await ActivityModel.insertMany(items, { ordered: false });
  } catch (err) {
    logger.error({ err }, 'Failed to bulk log activities');
  }
};
