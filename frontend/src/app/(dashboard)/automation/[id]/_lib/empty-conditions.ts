import type { WfConditions } from '@/types/api';

/** A condition set that always matches. */
export const emptyConds: WfConditions = { match: 'all', conditions: [] };
