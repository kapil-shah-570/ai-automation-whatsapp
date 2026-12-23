'use client';
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { ContentType, MarketingContent } from '@/types/api';
import { TYPES } from '../_lib/utils';

export function GenerateModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [type, setType] = useState<ContentType>('social_post');
  const [b, setB] = useState({ goal: '', audience: '', product: '', tone: '', platform: 'instagram', language: 'English', offer: '', keywords: '', extra: '' });
  const gen = useMutationToast(() => api.post<MarketingContent>('/marketing/generate', { type, brief: Object.fromEntries(Object.entries(b).filter(([, v]) => v.trim())) }), { success: 'Draft generated', invalidate: [['marketing']], onSuccess: (c) => onCreated(c._id) });
  const f = (k: keyof typeof b, label: string, ph?: string, area?: boolean) => <Field label={label}>{area ? <Textarea rows={2} placeholder={ph} value={b[k]} onChange={(e) => setB({ ...b, [k]: e.target.value })} /> : <Input placeholder={ph} value={b[k]} onChange={(e) => setB({ ...b, [k]: e.target.value })} />}</Field>;
  return (
    <Modal open onClose={onClose} title="Generate marketing content" description="Uses your brand description, voice, audience and objectives from Settings. Unknown facts appear as [placeholders]." size="lg" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => gen.mutate(undefined)} loading={gen.isPending} disabled={!b.goal.trim()}><Sparkles className="h-4 w-4" /> Generate</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Content type" className="sm:col-span-2"><Select value={type} onChange={(e) => setType(e.target.value as ContentType)}>{TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select></Field>
        <div className="sm:col-span-2">{f('goal', 'Goal (required)', 'e.g. Announce our new spring menu and drive weekend bookings', true)}</div>
        {f('product', 'Product / service', 'e.g. Spring tasting menu')}
        {f('audience', 'Audience', 'e.g. Young professionals in Kathmandu')}
        {type === 'social_post' && <Field label="Platform"><Select value={b.platform} onChange={(e) => setB({ ...b, platform: e.target.value })}><option value="instagram">Instagram</option><option value="facebook">Facebook</option><option value="linkedin">LinkedIn</option><option value="tiktok">TikTok</option></Select></Field>}
        {f('tone', 'Tone (optional)', 'Overrides the brand voice')}
        {f('language', 'Language')}
        {(type === 'offer' || type === 'email_campaign' || type === 'whatsapp_message' || type === 'ad_copy') && f('offer', 'Offer details', 'e.g. 20% off, valid until 31 March')}
        {f('keywords', type === 'blog_post' ? 'SEO keywords' : 'Keywords', type === 'blog_post' ? 'Main keyword first, e.g. hotel in pokhara, lakeside rooms' : 'Comma-separated')}
        <div className="sm:col-span-2">{f('extra', 'Anything else', 'Must-include facts, links to use (https://…), image or banner links, things to avoid…', true)}</div>
      </div>
    </Modal>
  );
}
