'use client';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui';
import { api } from '@/lib/api-client';

export function MediaImage({ messageId }: { messageId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let revoke: string | null = null;
    api.get<Blob>(`/whatsapp/media/${messageId}`).then((b) => { revoke = URL.createObjectURL(b); setUrl(revoke); }, () => setFailed(true));
    return () => { if (revoke) URL.revokeObjectURL(revoke); };
  }, [messageId]);
  if (failed) return <Badge tone="red">Media unavailable</Badge>;
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt="Customer attachment" className="mb-1 max-h-64 rounded-lg" /> : <span className="text-xs opacity-70">Loading image…</span>;
}
