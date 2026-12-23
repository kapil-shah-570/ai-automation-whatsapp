'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { CampaignForm } from '../_components/campaign-form';
import { SubmitRow } from '../_components/submit-row';
import { draftFromCampaign, draftToBody, draftValid } from '../_lib/campaign-draft';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { Campaign } from '@/types/api';

export default function NewCampaignPage() {
  const router = useRouter();
  const [draft, setDraft] = useState(draftFromCampaign());
  const save = useMutationToast(() => api.post<Campaign>('/campaigns', draftToBody(draft)), { success: 'Campaign saved as draft', invalidate: [['campaigns']], onSuccess: (c) => router.push(`/campaigns/${c._id}`) });
  return (
    <RequirePermission permission="campaigns:write">
      <PageHeader title="New campaign" description="Save as a draft, review it, then launch. It sends straight away; approval is only asked for if an admin turned it on in Settings → Policies." />
      <CampaignForm value={draft} onChange={setDraft} />
      <SubmitRow><Button variant="outline" onClick={() => router.push('/campaigns')}>Cancel</Button><Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!draftValid(draft)}>Save draft</Button></SubmitRow>
    </RequirePermission>
  );
}
