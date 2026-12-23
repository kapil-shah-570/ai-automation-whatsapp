import { Check } from 'lucide-react';

/** Shown after the message is sent. */
export function FormSuccess({ name, onReset }: { name: string; onReset: () => void }) {
  return (
    <div role="status" className="flex min-h-[420px] flex-col justify-center py-6">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ink text-paper"><Check className="h-6 w-6" /></span>
      <h2 className="mt-8 font-display text-4xl leading-tight text-balance">Thank you{name ? `, ${name.split(' ')[0]}` : ''}.</h2>
      <p className="mt-3 max-w-sm leading-relaxed text-muted">Your message has reached us. A person on our team will reply, usually within one working day.</p>
      <button type="button" onClick={onReset} className="mt-8 w-fit text-sm font-medium underline decoration-[var(--border)] underline-offset-[6px] hover:decoration-current">Send another message</button>
    </div>
  );
}
