'use client';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { Field, Input, Select } from '@/components/ui';
import { api } from '@/lib/api-client';
import type { Segment } from '@/types/api';
import { FOLLOW_UP_LABELS, type SentBefore, type Who } from '../_lib/send-utils';
import { ContactPicker } from './contact-picker';
import { FilePicker } from './file-picker';
import { ChoiceCard } from './choice-card';
import { SendStep } from './send-step';

interface Props {
  who: Who; setWho: (w: Who) => void;
  fileIds: string[]; setFileIds: (ids: string[]) => void;
  sentBefore: SentBefore; setSentBefore: (s: SentBefore) => void;
  tag: string; setTag: (t: string) => void;
  segmentId: string; setSegmentId: (s: string) => void;
  purpose: 'marketing' | 'service'; setPurpose: (p: 'marketing' | 'service') => void;
  /** The chosen WhatsApp template is a Marketing template, so "Service update" is not allowed. */
  lockMarketing: boolean;
  picked: Record<string, string>; setPicked: (p: Record<string, string>) => void;
  /** Set when opened from an earlier send ("send another message"). */
  followUp?: { name: string; group: string; total: number } | null;
}

/** Step 1: who receives it, and whether it is a promotion or a service update. */
export function AudienceStep({ who, setWho, fileIds, setFileIds, sentBefore, setSentBefore, tag, setTag, segmentId, setSegmentId, purpose, setPurpose, lockMarketing, picked, setPicked, followUp }: Props) {
  const segments = useQuery({ queryKey: ['segments', 'all'], queryFn: () => api.list<Segment>('/segments?limit=100'), enabled: who === 'segment' });
  return (
    <SendStep n={1} title="Who should receive it?" icon={<Users className="h-5 w-5" />}>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {([['all', 'All contacts'], ['file', 'Excel / CSV files'], ['tag', 'Contacts with a tag'], ['segment', 'A saved group'], ['pick', 'Pick people']] as [Who, string][]).map(([k, l]) => (
          <ChoiceCard key={k} active={who === k} onClick={() => setWho(k)}>{l}</ChoiceCard>
        ))}
        {followUp && <ChoiceCard active={who === 'campaign'} onClick={() => setWho('campaign')} sub={`${followUp.total} ${FOLLOW_UP_LABELS[followUp.group] ?? 'people'}`}>From “{followUp.name}”</ChoiceCard>}
      </div>
      {who === 'file' && <FilePicker selected={fileIds} onChange={setFileIds} sentBefore={sentBefore} setSentBefore={setSentBefore} />}
      {who === 'pick' && <ContactPicker selected={picked} onChange={setPicked} />}
      {who === 'tag' && <Field label="Tag" hint="Exactly as it appears on the contact, e.g. vip"><Input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="vip" /></Field>}
      {who === 'segment' && (
        <Field label="Group"><Select value={segmentId} onChange={(e) => setSegmentId(e.target.value)}>
          <option value="">Choose a group…</option>{segments.data?.data.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
        </Select></Field>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <ChoiceCard active={purpose === 'marketing'} onClick={() => setPurpose('marketing')} sub="Offers, news, promotions. Only goes to people marked as agreed to receive them.">Promotion</ChoiceCard>
        <ChoiceCard active={purpose === 'service'} onClick={() => !lockMarketing && setPurpose('service')} sub={lockMarketing ? 'Not with this template: it is a Marketing template. Pick an "Updates" template in step 2 to send a service update.' : 'Order, booking, account or appointment updates. Goes to every contact with a number who did not unsubscribe.'}>Service update</ChoiceCard>
      </div>
    </SendStep>
  );
}
