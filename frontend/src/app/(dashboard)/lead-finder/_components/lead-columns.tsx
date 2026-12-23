import { Briefcase, Globe, Globe2, Mail, MapPin, Phone, Star } from 'lucide-react';
import type { Column } from '@/components/tables/data-table';
import { Badge, StatusBadge } from '@/components/ui';
import { formatNumber, titleCase } from '@/lib/utils';
import { COLUMNS, SOURCE_LABEL, type Lead } from '../_lib/types';
import { SOCIAL_LABEL, host } from '../_lib/results-options';

/** Table columns of the results, in the order of COLUMNS, limited to the ones shown. */
export function leadColumns({ shownCols, running, amenityLabel }: { shownCols: string[]; running: boolean; amenityLabel: Map<string, string> }): Column<Lead>[] {
  const all: Record<string, Column<Lead>> = {
    name: { key: 'name', header: 'Business', cell: (l) => <div className="max-w-xs"><p className="font-medium">{l.name}</p>{!shownCols.includes('address') && <p className="truncate text-xs text-muted">{l.address?.full ?? [l.address?.street, l.address?.city].filter(Boolean).join(', ')}</p>}</div> },
    category: { key: 'category', header: 'Category', cell: (l) => <span className="text-sm">{l.category ? titleCase(l.category) : '—'}</span> },
    phone: {
      key: 'phone', header: 'Phone',
      cell: (l) => l.phone ? <div className="text-sm"><a href={`tel:${l.phone}`} className="flex items-center gap-1.5 whitespace-nowrap hover:underline"><Phone className="h-3.5 w-3.5 text-muted" />{l.phone}</a>{l.phones.length > 1 && <p className="text-xs text-muted">+{l.phones.length - 1} more</p>}</div> : <span className="text-xs text-muted">—</span>,
    },
    email: {
      key: 'email', header: 'Email',
      cell: (l) => l.email ? <div className="text-sm"><a href={`mailto:${l.email}`} className="flex items-center gap-1.5 hover:underline"><Mail className="h-3.5 w-3.5 text-muted" />{l.email}</a>{l.emails.length > 1 && <p className="text-xs text-muted">+{l.emails.length - 1} more</p>}</div>
        : <span className="text-xs text-muted">{running && l.website ? 'checking website…' : '—'}</span>,
    },
    website: { key: 'website', header: 'Website', cell: (l) => l.website ? <a href={l.website} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm text-brand-600 hover:underline"><Globe className="h-3.5 w-3.5" />{host(l.website)}</a> : <span className="text-xs text-muted">—</span> },
    address: { key: 'address', header: 'Address', cell: (l) => <span className="block max-w-xs text-sm">{l.address?.full ?? ([l.address?.street, l.address?.postalCode].filter(Boolean).join(', ') || '—')}</span> },
    city: { key: 'city', header: 'City', cell: (l) => <span className="text-sm">{l.address?.city || '—'}</span> },
    rating: { key: 'rating', header: 'Rating', cell: (l) => l.rating !== undefined && l.rating !== null ? <span className="flex items-center gap-1 whitespace-nowrap text-sm"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{l.rating} <span className="text-xs text-muted">({formatNumber(l.reviews ?? 0)})</span></span> : <span className="text-xs text-muted">—</span> },
    services: {
      key: 'services', header: 'Services',
      cell: (l) => l.amenities?.length ? (
        <div className="flex max-w-[16rem] flex-wrap gap-1">
          {l.amenities.slice(0, 6).map((a) => <Badge key={a} tone={['pool', 'bar', 'nightclub', 'spa', 'casino'].includes(a) ? 'purple' : 'gray'}>{amenityLabel.get(a) ?? titleCase(a)}</Badge>)}
          {l.amenities.length > 6 && <span className="text-xs text-muted" title={l.amenities.slice(6).map((a) => amenityLabel.get(a) ?? a).join(', ')}>+{l.amenities.length - 6}</span>}
        </div>
      ) : <span className="text-xs text-muted">{running && l.website ? 'checking…' : '—'}</span>,
    },
    hiring: {
      key: 'hiring', header: 'Hiring',
      cell: (l) => {
        const h = l.hiring;
        if (!h || h.status === 'unknown') return <span className="text-xs text-muted">{running && l.website ? 'checking…' : '—'}</span>;
        if (h.status !== 'hiring') return <span className="text-xs text-muted">{h.status === 'no_openings' ? 'No openings' : 'No info'}{h.careersUrl && <> · <a href={h.careersUrl} target="_blank" rel="noreferrer" className="hover:underline">careers</a></>}</span>;
        return (
          <div className="max-w-[16rem] space-y-0.5 text-xs">
            <div className="flex flex-wrap gap-1"><Badge tone="green"><Briefcase className="mr-1 inline h-3 w-3" />Hiring</Badge>{h.international && <Badge tone="blue"><Globe2 className="mr-1 inline h-3 w-3" />International</Badge>}</div>
            {h.jobs.length > 0 && <p className="truncate text-muted" title={h.jobs.map((j) => j.title).join('\n')}>{h.jobs.slice(0, 2).map((j) => j.title).join(', ')}{h.jobs.length > 2 ? ` +${h.jobs.length - 2}` : ''}</p>}
            {h.careersUrl && <a href={h.careersUrl} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">Careers page</a>}
            {!h.careersUrl && h.jobs[0]?.url && <a href={h.jobs[0].url} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">Job listing</a>}
          </div>
        );
      },
    },
    social: { key: 'social', header: 'Social', cell: (l) => <div className="flex max-w-[12rem] flex-wrap gap-1">{Object.entries(l.socials ?? {}).map(([k, v]) => <a key={k} href={v} target="_blank" rel="noreferrer"><Badge>{SOCIAL_LABEL[k] ?? k}</Badge></a>)}{!Object.keys(l.socials ?? {}).length && <span className="text-xs text-muted">—</span>}</div> },
    hours: { key: 'hours', header: 'Hours', cell: (l) => <span className="block max-w-[14rem] truncate text-xs" title={l.openingHours}>{l.openingHours ?? '—'}</span> },
    map: { key: 'map', header: 'Map', cell: (l) => l.mapsUrl ? <a href={l.mapsUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-brand-600 hover:underline"><MapPin className="h-3 w-3" />Open</a> : <span className="text-xs text-muted">—</span> },
    search: { key: 'search', header: 'Search', cell: (l) => typeof l.searchId === 'object' && l.searchId ? <span className="text-xs text-muted">{l.searchId.keyword} · {l.searchId.location}</span> : '—' },
    source: { key: 'source', header: 'Source', cell: (l) => <Badge>{SOURCE_LABEL[l.source] ?? l.source}</Badge> },
    status: { key: 'status', header: 'Status', cell: (l) => (l.status === 'new' ? <Badge>New</Badge> : <StatusBadge status={l.status} />) },
  };
  return COLUMNS.filter((c) => shownCols.includes(c.key)).map((c) => all[c.key]!);
}
