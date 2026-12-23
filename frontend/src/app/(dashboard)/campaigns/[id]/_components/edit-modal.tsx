'use client';
import { useState } from 'react';
import { Button, Modal } from '@/components/ui';
import { CampaignForm } from '../../_components/campaign-form';
import { draftFromCampaign, draftToBody, draftValid } from '../../_lib/campaign-draft';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { Campaign } from '@/types/api';

export function EditModal({ c, onClose }: { c: Campaign; onClose: () => void }) {
  const [draft, setDraft] = useState(draftFromCampaign(c));
  const save = useMutationToast(() => { const { channel: _c, ...body } = draftToBody(draft); return api.patch(`/campaigns/${c._id}`, body); }, { success: 'Campaign updated', invalidate: [['campaign', c._id], ['campaigns']], onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title="Edit campaign" size="xl" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!draftValid(draft)}>Save</Button></>}>
      <CampaignForm value={draft} onChange={setDraft} lockChannel />
    </Modal>
  );
}
