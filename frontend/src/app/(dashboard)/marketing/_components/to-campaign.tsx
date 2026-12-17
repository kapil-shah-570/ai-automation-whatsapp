'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Button, Field, Select } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { Campaign, Segment } from '@/types/api';

export function ToCampaign({ id, onDone }: { id: string; onDone: () => void }) {
  const router = useRouter();
  const segments = useQuery({ queryKey: ['segments', 'all'], queryFn: () => api.list<Segment>('/segments?limit=100') });
  const [segmentId, setSegmentId] = useState('');
  const go = useMutationToast(() => api.post<Campaign>(`/marketing/${id}/to-campaign`, { audience: { type: 'segment', segmentId } }), { success: 'Draft campaign created', invalidate: [['marketing'], ['campaigns']], onSuccess: (c) => { onDone(); router.push(`/campaigns/${c._id}`); } });
  return <div className="space-y-3"><p className="text-sm text-muted">Creates a draft email campaign with this approved copy. You can review it and launch it from Campaigns.</p><Field label="Audience segment"><Select value={segmentId} onChange={(e) => setSegmentId(e.target.value)}><option value="">Select…</option>{segments.data?.data.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</Select></Field><Button onClick={() => go.mutate(undefined)} disabled={!segmentId} loading={go.isPending}>Create draft campaign</Button></div>;
}
