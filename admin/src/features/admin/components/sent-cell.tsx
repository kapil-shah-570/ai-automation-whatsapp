import { formatNumber } from '@/lib/utils';

/** Messages that went out, with the ones that did not below. */
export const SentCell = ({ sent, notSent, waiting }: { sent: number; notSent: number; waiting: number }) => (
  <div className="whitespace-nowrap tabular-nums">
    <p className={sent ? 'font-medium' : 'text-muted'}>{formatNumber(sent)}</p>
    {notSent > 0 && <p className="text-xs text-red-600">{formatNumber(notSent)} not sent</p>}
    {waiting > 0 && <p className="text-xs text-muted">{formatNumber(waiting)} waiting</p>}
  </div>
);
