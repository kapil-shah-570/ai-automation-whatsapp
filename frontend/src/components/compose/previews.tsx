'use client';
import { useState } from 'react';
import { Copy, ExternalLink, Info, Monitor, Smartphone } from 'lucide-react';
import { Button, Spinner } from '@/components/ui';
import { cn } from '@/lib/utils';
import { copyRich, useWhatsAppPreview, type WhatsAppMessage } from './compose-api';
import { WaText } from './wa-text';

const SAMPLE: Record<string, string> = { 'customer.firstName': 'Asha', 'customer.fullName': 'Asha Rai', 'customer.companyName': 'Rai Traders', 'customer.city': 'Pokhara', unsubscribeUrl: '#' };
/** Fills {{placeholders}} with a sample person, the way the first customer will see it. */
export const withSample = (s: string) => s.replace(/\{\{\s*([\w.]+)\s*(?:\|\s*([^}]*))?\}\}/g, (_m, k: string, d?: string) => SAMPLE[k] ?? d?.trim() ?? '');

/** The email exactly as it is sent, on a desktop or phone width, with a copy button. */
export function EmailPreview({ html, text, loading, subject, preheader }: { html: string; text: string; loading?: boolean; subject?: string; preheader?: string }) {
  const [phone, setPhone] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">Live preview {loading && <Spinner className="h-3.5 w-3.5" />}</p>
        <div className="flex items-center gap-1">
          <div className="flex rounded-lg border border-default p-0.5" role="group" aria-label="Preview size">
            <button type="button" aria-pressed={!phone} title="Computer" onClick={() => setPhone(false)} className={cn('rounded-md p-1.5', !phone ? 'bg-surface-2 text-default' : 'text-muted')}><Monitor className="h-4 w-4" /></button>
            <button type="button" aria-pressed={phone} title="Phone" onClick={() => setPhone(true)} className={cn('rounded-md p-1.5', phone ? 'bg-surface-2 text-default' : 'text-muted')}><Smartphone className="h-4 w-4" /></button>
          </div>
          <Button size="sm" variant="outline" type="button" disabled={!html} onClick={() => copyRich(withSample(html).replace(/href="#"/g, ''), withSample(text), 'Email copied with its formatting')}><Copy className="h-3.5 w-3.5" /> Copy</Button>
        </div>
      </div>
      {(subject || preheader) && (
        <div className="rounded-lg border border-default bg-surface-2 px-3 py-2 text-sm">
          <p className="truncate"><b>{withSample(subject ?? '') || '(no subject)'}</b>{preheader && <span className="text-muted"> — {withSample(preheader)}</span>}</p>
          <p className="text-[11px] text-muted">How it looks in the inbox</p>
        </div>
      )}
      <div className="flex justify-center rounded-lg bg-surface-2 p-2">
        {html
          ? <iframe title="Email preview" sandbox="" className={cn('h-[560px] rounded-md border border-default bg-white transition-all', phone ? 'w-[375px]' : 'w-full')} srcDoc={withSample(html)} />
          : <p className="py-16 text-sm text-muted">Start writing to see your email here.</p>}
      </div>
      <p className="text-[11px] text-muted">Shown for a sample customer “Asha Rai”. Each person sees their own name.</p>
      {sizeKb(html) > 95 && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
          This email is {sizeKb(html)} KB. Gmail cuts emails over about 100 KB and shows “[Message clipped]”, so people may not see the end (and the unsubscribe link).
          Shorten the text, or use picture links (https://…) instead of pictures pasted into the HTML.
        </p>
      )}
    </div>
  );
}

/** Size of the email as it is sent (UTF-8 bytes), in KB. */
const sizeKb = (html: string) => Math.round(new Blob([html]).size / 1024);

/** The WhatsApp message exactly as the customer gets it (text, picture with caption, or a message with a tap button). */
export function WhatsAppBubble({ message, notes = [], loading }: { message?: WhatsAppMessage; notes?: string[]; loading?: boolean }) {
  const text = !message ? '' : message.type === 'text' ? message.text : message.type === 'image' ? message.media.caption ?? '' : message.interactive.body.text;
  const image = message?.type === 'image' ? message.media.link : message?.type === 'interactive' ? message.interactive.header?.image?.link : undefined;
  const button = message?.type === 'interactive' ? message.interactive.action.parameters : undefined;
  const copyText = withSample([text, button ? `${button.display_text}: ${button.url}` : ''].filter(Boolean).join('\n\n'));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">Live preview {loading && <Spinner className="h-3.5 w-3.5" />}</p>
        <Button size="sm" variant="outline" type="button" disabled={!message} onClick={() => copyRich('', copyText, 'Copied with WhatsApp formatting')}><Copy className="h-3.5 w-3.5" /> Copy</Button>
      </div>
      <div className="rounded-lg bg-[#efeae2] p-3 dark:bg-[#0b141a]">
        {message ? (
          <div className="max-w-sm overflow-hidden rounded-lg rounded-tl-none bg-white text-sm text-[#111b21] shadow-sm dark:bg-[#202c33] dark:text-[#e9edef]">
            {/* eslint-disable-next-line @next/next/no-img-element -- any https picture link the business gives */}
            {image && <img src={image} alt="" className="max-h-64 w-full object-cover" />}
            {text && <p className="whitespace-pre-wrap break-words px-3 py-2"><WaText text={withSample(text)} /></p>}
            {button && <a href={button.url} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 border-t border-black/10 py-2 font-medium text-[#027eb5] dark:border-white/10 dark:text-[#53bdeb]"><ExternalLink className="h-3.5 w-3.5" />{button.display_text}</a>}
          </div>
        ) : <p className="py-8 text-center text-sm text-muted">Start writing to see your message here.</p>}
      </div>
      {message && <p className="text-[11px] text-muted">{message.type === 'interactive' ? 'Sent as a message with a tap button.' : message.type === 'image' ? 'Sent as a picture with your text as the caption.' : 'Sent as a formatted text message.'} Shown for a sample customer “Asha Rai”.</p>}
      {notes.map((n) => <p key={n} className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-400"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{n}</p>)}
    </div>
  );
}

/** A written WhatsApp message (campaigns, approvals) shown exactly as customers get it. */
export function WrittenWhatsAppPreview({ text }: { text: string }) {
  const q = useWhatsAppPreview(text);
  return <WhatsAppBubble message={q.data?.message} notes={q.data?.notes} loading={q.isFetching} />;
}
