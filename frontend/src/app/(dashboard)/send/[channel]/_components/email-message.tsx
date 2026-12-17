'use client';
import { Mail } from 'lucide-react';
import { Button, Field, Input, Textarea } from '@/components/ui';
import { SendStep } from './send-step';

interface Props { n: number; subject: string; setSubject: (s: string) => void; body: string; setBody: (fn: (b: string) => string) => void }

/** Email message: subject + plain text (turned into a clean email automatically). */
export function EmailMessage({ n, subject, setSubject, body, setBody }: Props) {
  return (
    <SendStep n={n} title="Your email" icon={<Mail className="h-5 w-5" />}>
      <Field label="Subject" required><Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Our new winter collection is here" maxLength={300} /></Field>
      <Field label="Message" required hint="Write normally; leave an empty line between paragraphs. {{customer.firstName|there}} becomes each person's first name. An unsubscribe link is added automatically to promotions.">
        <Textarea rows={10} value={body} onChange={(e) => setBody(() => e.target.value)} />
      </Field>
      <Button size="sm" variant="outline" onClick={() => setBody((b) => `${b}{{customer.firstName|there}}`)}>Insert first name</Button>
    </SendStep>
  );
}
