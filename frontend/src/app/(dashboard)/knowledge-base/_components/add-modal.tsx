'use client';
import { useState } from 'react';
import { Button, Field, Input, Modal, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';

export function AddModal({ kind, onClose }: { kind: 'url' | 'text'; onClose: () => void }) {
  const [v, setV] = useState({ title: '', url: '', text: '' });
  const save = useMutationToast(() => (kind === 'url' ? api.post('/knowledge-base/url', { url: v.url, title: v.title || undefined }) : api.post('/knowledge-base/text', { title: v.title, text: v.text })), { success: 'Added. Processing has started.', invalidate: [['kb-docs']], onSuccess: onClose });
  const valid = kind === 'url' ? /^https?:\/\//.test(v.url) : v.title.trim() && v.text.trim().length >= 20;
  return (
    <Modal open onClose={onClose} title={kind === 'url' ? 'Add a web page' : 'Add text'} size={kind === 'text' ? 'lg' : 'md'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!valid}>Add</Button></>}>
      <div className="space-y-4">
        {kind === 'url' && <Field label="Public URL" hint="Only public http(s) pages; private network addresses are blocked."><Input placeholder="https://example.com/faq" value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} /></Field>}
        <Field label={kind === 'url' ? 'Title (optional)' : 'Title'} required={kind === 'text'}><Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
        {kind === 'text' && <Field label="Content" hint="FAQs, policies, product details: anything customers ask about."><Textarea rows={12} value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} /></Field>}
      </div>
    </Modal>
  );
}
