import type { TourVisual as Kind } from '../_lib/home-content';
import { AutoReplyMock } from './mocks/auto-reply-mock';
import { CampaignMock } from './mocks/campaign-mock';
import { InboxMock } from './mocks/inbox-mock';
import { LeadFinderMock } from './mocks/lead-finder-mock';

/** The picture for one part of the product tour. */
export function TourVisual({ kind }: { kind: Kind }) {
  if (kind === 'inbox') return <InboxMock />;
  if (kind === 'auto-reply') return <AutoReplyMock />;
  if (kind === 'leads') return <LeadFinderMock />;
  return <CampaignMock />;
}
