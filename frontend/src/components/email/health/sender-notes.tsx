import Link from 'next/link';
import { MailWarning } from 'lucide-react';
import { Card, CardBody } from '@/components/ui';
import type { EmailHealth } from './health-api';

/** Senders whose returned emails the app cannot see yet, with the step that fixes it. */
export function SenderNotes({ senders }: { senders: EmailHealth['senders'] }) {
  const blind = senders.filter((s) => s.fix);
  if (!blind.length) return null;
  return (
    <Card className="border-amber-300">
      <CardBody className="space-y-2 text-sm">
        <p className="flex items-center gap-2 font-medium"><MailWarning className="h-4 w-4 text-amber-600" /> The app cannot see returned emails for:</p>
        <ul className="space-y-1">
          {blind.map((s) => (
            <li key={`${s.provider}-${s.address}`}><b>{s.address}</b>: {s.fix === 'mailbox'
              ? 'returned emails land in this mailbox. Connect the same address under “Support inbox (receive emails)” so the app can read them.'
              : 'no delivery report has come in yet. If you already sent emails with it, add the webhook in its connection settings.'}</li>
          ))}
        </ul>
        <Link href="/integrations" className="text-brand-600 hover:underline">Open Connections</Link>
      </CardBody>
    </Card>
  );
}
