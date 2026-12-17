'use client';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, PageLoader, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api-client';
import { formatNumber } from '@/lib/utils';
import type { CustomerImport } from '@/types/api';
import { MappingStep } from './mapping-step';
import { ProgressView } from './progress-view';

export function ImportDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ['import', id],
    queryFn: () => api.get<CustomerImport>(`/imports/${id}`),
    refetchInterval: (query) => (['queued', 'processing', 'cancelling'].includes(query.state.data?.status ?? '') ? 1500 : false),
  });
  if (q.isLoading) return <PageLoader />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const imp = q.data;
  return (
    <Card>
      <CardHeader title={imp.fileName} description={`${formatNumber(imp.totalRows)} data rows · ${imp.fileKind.toUpperCase()}`} actions={<><StatusBadge status={imp.status} /><Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></Button></>} />
      <CardBody>{imp.status === 'uploaded' ? <MappingStep imp={imp} /> : <ProgressView imp={imp} />}</CardBody>
    </Card>
  );
}
