'use client';
import { useState } from 'react';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatNumber } from '@/lib/utils';
import type { Campaign } from '@/types/api';

export function LaunchModal({ c, onClose }: { c: Campaign; onClose: () => void }) {
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState('');
  const launch = useMutationToast(() => api.post<{ approvalRequired: boolean }>(`/campaigns/${c._id}/launch`, when === 'later' && at ? { scheduledAt: new Date(at).toISOString() } : {}), {
    success: (r) => (r.approvalRequired ? 'Submitted for approval' : 'Campaign scheduled'), invalidate: [['campaign', c._id], ['campaigns']], onSuccess: onClose,
  });
  return (
    <Modal open onClose={onClose} title={`Launch “${c.name}”`} description="Eligibility (consent, opt-out, suppression, frequency limits) is checked again for every recipient at send time." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => launch.mutate(undefined)} loading={launch.isPending} disabled={when === 'later' && !at}>Launch</Button></>}>
      <div className="space-y-4">
        <Field label="When"><Select value={when} onChange={(e) => setWhen(e.target.value as 'now' | 'later')}><option value="now">As soon as approved</option><option value="later">At a scheduled time</option></Select></Field>
        {when === 'later' && <Field label="Send at (your local time)"><Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></Field>}
        <p className="text-sm text-muted">Estimated reachable recipients: <b>{formatNumber(c.audienceSize)}</b></p>
      </div>
    </Modal>
  );
}
