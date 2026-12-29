'use client';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { RequirePermission } from '@/components/layout/require-permission';
import { ErrorState, PageLoader } from '@/components/ui';
import { api } from '@/lib/api-client';
import type { ContactFiles } from '@/types/api';
import { ContactFilesView } from './contact-files-view';
import { CustomersView, type CustomersScope } from './customers-view';

const ACTIVE = ['queued', 'processing', 'cancelling'];

/**
 * Contacts opens on the imported Excel files. ?file=<id> shows one file's contacts, ?file=none those from no file,
 * ?file=all everyone. Links with a segment or tag, and accounts without any file, go straight to the contacts.
 */
export function ContactsHome() {
  return <RequirePermission permission="customers:read"><Contacts /></RequirePermission>;
}

function Contacts() {
  const sp = useSearchParams();
  const file = sp.get('file');
  const segmentId = sp.get('segmentId') ?? undefined;
  const tags = sp.get('tags') ?? undefined;
  const q = useQuery({
    queryKey: ['customers', 'files'],
    queryFn: () => api.get<ContactFiles>('/customers/files'),
    refetchOnMount: 'always',
    refetchInterval: (query) => (query.state.data?.files.some((f) => ACTIVE.includes(f.status)) ? 3000 : false),
  });

  const show = (scope: CustomersScope) => <CustomersView key={`${file}|${segmentId}|${tags}`} scope={scope} />;
  if (segmentId || tags) return show({ title: 'Contacts', segmentId, tags, backToFiles: !!q.data?.files.length });
  if (q.isLoading) return <PageLoader />;
  if (!q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!file && q.data.files.length) return <ContactFilesView data={q.data} />;
  const backToFiles = q.data.files.length > 0;
  if (!file || file === 'all') return show({ title: 'All contacts', backToFiles });
  if (file === 'none') return show({ title: 'Added without a file', importId: 'none', backToFiles });
  return show({ title: q.data.files.find((f) => f._id === file)?.fileName ?? 'Contacts from this file', importId: file, backToFiles: true });
}
