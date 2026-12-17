import { Badge } from '@/components/ui';
import { messageStatus } from '@/lib/message-status';

/** Status in plain words; hover shows what it means. */
export function MessageStatusPill({ status }: { status: string }) {
  const s = messageStatus(status);
  return <span title={s.help}><Badge tone={s.tone}>{s.label}</Badge></span>;
}
