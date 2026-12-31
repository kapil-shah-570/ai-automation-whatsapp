import { Badge } from '@/components/ui';
import type { EmailCheck } from '@/types/api';
import { addressOf } from './health-api';

/** Is this contact's email address working? The reason shows on hover. */
export const AddressBadge = ({ check }: { check?: EmailCheck }) => {
  const a = addressOf(check);
  return <span title={check?.reason ?? a.help}><Badge tone={a.tone}>{a.label}</Badge></span>;
};
