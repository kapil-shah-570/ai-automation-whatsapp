'use client';
import { Clock, Gauge } from 'lucide-react';
import { Field, Input } from '@/components/ui';
import { sendDuration } from '@/lib/utils';
import { SPEEDS, type Channel } from '../_lib/send-utils';
import { ChoiceCard } from './choice-card';
import { SendStep } from './send-step';

interface Props {
  n: number; channels: Channel[]; recipients: number;
  when: 'now' | 'later'; setWhen: (w: 'now' | 'later') => void;
  at: string; setAt: (a: string) => void;
  speed: number; setSpeed: (s: number) => void;
}

/** Last step: now or later, and how fast. */
export function TimingStep({ n, channels, recipients, when, setWhen, at, setAt, speed, setSpeed }: Props) {
  return (
    <SendStep n={n} title="When and how fast?" icon={<Clock className="h-5 w-5" />}>
      <div className="grid gap-2 sm:grid-cols-2">
        <ChoiceCard active={when === 'now'} onClick={() => setWhen('now')}>Send now</ChoiceCard>
        <ChoiceCard active={when === 'later'} onClick={() => setWhen('later')}>Schedule for later</ChoiceCard>
      </div>
      {when === 'later' && <Field label="Date and time"><Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></Field>}
      <div>
        <p className="mb-2 flex items-center gap-1 text-sm font-medium"><Gauge className="h-4 w-4" /> Speed</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {SPEEDS.map((s) => <ChoiceCard key={s.key} active={speed === s.key} onClick={() => setSpeed(s.key)} sub={recipients ? `≈ ${sendDuration(recipients, s.key)}` : s.hint}>{s.label}</ChoiceCard>)}
        </div>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
          <li>Nothing is sent during quiet hours (Settings → Policies). Messages wait and go out automatically afterwards.</li>
          {channels.includes('whatsapp') && <li>WhatsApp: Meta limits how many people one number can message per day (250 → 1,000 → 10,000 → 100,000 as your quality grows). 5,000 a day needs the 10,000 level.</li>}
          {channels.includes('email') && <li>Email: thousands per day need Amazon SES or Resend with your own domain. Gmail allows about 500 a day; cPanel hosting often 100 to 500 an hour.</li>}
        </ul>
      </div>
    </SendStep>
  );
}
