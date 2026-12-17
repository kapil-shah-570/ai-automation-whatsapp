import { Badge } from '@/components/ui/badge';
import type { ConsentStatus } from '@/types/api';
export const ConsentBadge = ({ status, label }: { status?: ConsentStatus; label?: string }) => (
  <Badge tone={status === 'opted_in' ? 'green' : status === 'opted_out' ? 'red' : 'gray'}>
    {label ? `${label}: ` : ''}{status === 'opted_in' ? 'Opted in' : status === 'opted_out' ? 'Opted out' : 'Unknown'}
  </Badge>
);
