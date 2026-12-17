'use client';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { Field, Input, Select } from '@/components/ui';
import { api } from '@/lib/api-client';
import type { Segment } from '@/types/api';
import type { Who } from '../_lib/send-utils';
import { ChoiceCard } from './choice-card';
import { SendStep } from './send-step';

interface Props {
  who: Who; setWho: (w: Who) => void;
  tag: string; setTag: (t: string) => void;
  segmentId: string; setSegmentId: (s: string) => void;
  purpose: 'marketing' | 'service'; setPurpose: (p: 'marketing' | 'service') => void;
  /** The chosen WhatsApp template is a Marketing template, so "Service update" is not allowed. */
  lockMarketing: boolean;
}

/** Step 1: who receives it, and whether it is a promotion or a service update. */
export function AudienceStep({ who, setWho, tag, setTag, segmentId, setSegmentId, purpose, setPurpose, lockMarketing }: Props) {
  const segments = useQuery({ queryKey: ['segments', 'all'], queryFn: () => api.list<Segment>('/segments?limit=100'), enabled: who === 'segment' });
  return (
    <SendStep n={1} title="Who should receive it?" icon={<Users className="h-5 w-5" />}>
      <div className="grid gap-2 sm:grid-cols-3">
        {([['all', 'All contacts'], ['tag', 'Contacts with a tag'], ['segment', 'A saved group']] as [Who, string][]).map(([k, l]) => (
          <ChoiceCard key={k} active={who === k} onClick={() => setWho(k)}>{l}</ChoiceCard>
        ))}
      </div>
      {who === 'tag' && <Field label="Tag" hint="Exactly as it appears on the contact, e.g. vip"><Input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="vip" /></Field>}
      {who === 'segment' && (
        <Field label="Group"><Select value={segmentId} onChange={(e) => setSegmentId(e.target.value)}>
          <option value="">Choose a group…</option>{segments.data?.data.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
        </Select></Field>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <ChoiceCard active={purpose === 'marketing'} onClick={() => setPurpose('marketing')} sub="Offers, news, promotions. Only goes to people who agreed to receive marketing.">Promotion</ChoiceCard>
        <ChoiceCard active={purpose === 'service'} onClick={() => !lockMarketing && setPurpose('service')} sub={lockMarketing ? 'Not available: the chosen WhatsApp template is a Marketing template.' : 'Order, account or appointment updates for existing customers.'}>Service update</ChoiceCard>
      </div>
    </SendStep>
  );
}
