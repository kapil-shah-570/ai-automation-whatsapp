import { registerProcessor } from '../../queue/registry';
import { getQueue, QUEUES } from '../../queue/queues';
import { runDueReports } from './reports.service';

export const registerReportJobs = () => registerProcessor(QUEUES.analytics, 'reports-due', () => runDueReports());
export const scheduleReportJobs = () => getQueue(QUEUES.analytics).upsertJobScheduler('reports-due', { every: 5 * 60_000 }, { name: 'reports-due', data: {} });
