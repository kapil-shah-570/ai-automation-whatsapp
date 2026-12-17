'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Checkbox, Field, Input, Modal, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { SocialAccount, SocialPost, SocialProvider } from '@/types/api';

export const PLATFORM_LABEL: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok', email: 'Email', whatsapp: 'WhatsApp' };

export function Composer({ post, onClose, fromMarketingId, initialText }: { post?: SocialPost; onClose: () => void; fromMarketingId?: string; initialText?: string }) {
  const accounts = useQuery({ queryKey: ['social-accounts'], queryFn: () => api.get<SocialAccount[]>('/social/accounts') });
  const [text, setText] = useState(post?.text ?? initialText ?? '');
  const [mediaUrl, setMediaUrl] = useState(post?.mediaUrl ?? '');
  const [link, setLink] = useState(post?.link ?? '');
  const [selected, setSelected] = useState<string[]>(post?.targets.map((t) => `${t.provider}:${t.accountKey}`) ?? []);
  const targets = selected.map((s) => { const [provider, ...rest] = s.split(':'); return { provider: provider as SocialProvider, accountKey: rest.join(':') }; });
  const [issues, setIssues] = useState<Record<string, string[]>>({});
  useEffect(() => {
    const providers = [...new Set(targets.map((t) => t.provider))];
    if (!providers.length) return;
    const t = setTimeout(() => { api.post<Record<string, string[]>>('/social/validate', { text, mediaUrl: mediaUrl || undefined, link: link || undefined, providers }).then(setIssues).catch(() => undefined); }, 400);
    return () => clearTimeout(t);
  }, [text, mediaUrl, link, selected.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const body = { text, mediaUrl: mediaUrl || undefined, link: link || undefined, targets };
  const save = useMutationToast(() => (fromMarketingId ? api.post(`/social/posts/from-marketing/${fromMarketingId}`, { targets, mediaUrl: mediaUrl || undefined, link: link || undefined }) : post ? api.patch(`/social/posts/${post._id}`, body) : api.post('/social/posts', body)), { success: 'Post saved as draft', invalidate: [['social-posts'], ['marketing']], onSuccess: onClose });
  const allIssues = (targets.length ? Object.entries(issues).filter(([p]) => targets.some((t) => t.provider === p)) : []).flatMap(([p, list]) => list.map((m) => `${PLATFORM_LABEL[p]}: ${m}`));
  const connected = accounts.data?.filter((a) => a.status === 'connected') ?? [];
  return (
    <Modal open onClose={onClose} title={post ? 'Edit post' : 'New social post'} size="lg" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!targets.length || allIssues.length > 0}>Save draft</Button></>}>
      <div className="space-y-4">
        <Field label="Publish to">
          {accounts.data && !connected.length ? <p className="text-sm text-muted">No social accounts connected. Connect Facebook, Instagram or LinkedIn under Connections.</p> : (
            <div className="flex flex-wrap gap-4">{connected.map((a) => { const k = `${a.provider}:${a.accountKey}`; return <Checkbox key={k} label={`${PLATFORM_LABEL[a.provider]}: ${a.label}`} checked={selected.includes(k)} onChange={(e) => setSelected(e.target.checked ? [...selected, k] : selected.filter((x) => x !== k))} />; })}</div>
          )}
        </Field>
        <Field label={`Text (${text.length} characters)`}><Textarea rows={7} value={text} disabled={!!fromMarketingId} onChange={(e) => setText(e.target.value)} placeholder="What would you like to share?" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Image or video URL" hint="Public HTTPS link. Instagram/Facebook/LinkedIn: JPEG or PNG image. TikTok: .mp4/.mov video or .jpg/.webp photo (required)."><Input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="https://…/image.jpg or …/video.mp4" /></Field>
          <Field label="Link (optional)"><Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" /></Field>
        </div>
        {mediaUrl.startsWith('https://') && /\.(jpe?g|png)(\?|$)/i.test(mediaUrl) && <img src={mediaUrl} alt="Post image preview" className="max-h-48 rounded border border-default object-contain" />}
        {allIssues.length > 0 && <ul className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{allIssues.map((m) => <li key={m}>• {m}</li>)}</ul>}
      </div>
    </Modal>
  );
}
