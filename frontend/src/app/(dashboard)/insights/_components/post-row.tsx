import { ExternalLink, Heart, MessageCircle, Repeat2, Eye } from 'lucide-react';
import { Badge } from '@/components/ui';
import { formatDate, formatNumber } from '@/lib/utils';
import { FORMAT_NAMES, PLATFORM_NAMES, type InsightPost } from '../_lib/types';

/** One post with its engagement, used in rankings and the explorer. */
export function PostRow({ p, onUse }: { p: InsightPost; onUse?: (text: string) => void }) {
  const who = p.source === 'own' ? 'You' : p.source === 'competitor' ? `@${p.author ?? p.sourceKey}` : `#${p.sourceKey}`;
  return (
    <li className="flex gap-3 px-5 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <Badge tone={p.source === 'own' ? 'blue' : 'purple'}>{who}</Badge><span>{PLATFORM_NAMES[p.provider]}</span><span>· {FORMAT_NAMES[p.mediaType ?? ''] ?? p.mediaType}</span><span>· {formatDate(p.postedAt)}</span>
        </div>
        <p className="line-clamp-2">{p.text || <span className="text-muted">(no caption)</span>}</p>
        <p className="mt-1 flex flex-wrap gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1"><Heart className="h-3 w-3" />{formatNumber(p.likes)}</span>
          <span className="inline-flex items-center gap-1"><MessageCircle className="h-3 w-3" />{formatNumber(p.comments)}</span>
          {p.shares > 0 && <span className="inline-flex items-center gap-1"><Repeat2 className="h-3 w-3" />{formatNumber(p.shares)}</span>}
          {!!p.views && <span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" />{formatNumber(p.views)}</span>}
          <span>score {formatNumber(p.score)}</span>
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-brand-600 hover:underline">Open <ExternalLink className="h-3 w-3" /></a>}
        {onUse && p.source === 'own' && p.text && <button type="button" className="text-xs text-brand-600 hover:underline" onClick={() => onUse(p.text!)}>Post again</button>}
      </div>
    </li>
  );
}
