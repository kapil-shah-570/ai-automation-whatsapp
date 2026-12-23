import { registerProcessor } from '../../queue/registry';
import { QUEUES } from '../../queue/queues';
import { processLeadSearch } from './lead-finder.service';
import { registerLeadFinderProviders } from './lead-finder.providers';

export const registerLeadFinderJobs = () => {
  registerLeadFinderProviders();
  // Runs on the imports queue (30 min timeout, low concurrency): searching + crawling websites is slow, bursty work.
  registerProcessor(QUEUES.imports, 'lead-search', (job) => processLeadSearch({
    ...(job.data as { organizationId: string; searchId: string }),
    // On the last try a temporary error ends the search as failed instead of leaving it "searching" forever.
    finalAttempt: job.attemptsMade + 1 >= (job.opts.attempts ?? 1),
  }));
};
