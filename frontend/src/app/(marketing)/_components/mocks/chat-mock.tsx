import { ChatBubble } from './chat-bubble';
import { VoiceNote } from './voice-note';

/** The hero illustration: a WhatsApp-style conversation the auto-reply handles. Sample data. */
export function ChatMock() {
  return (
    <div aria-hidden className="overflow-hidden rounded-[22px] border border-default bg-surface shadow-[0_1px_0_var(--border),0_40px_90px_-40px_rgb(0_0_0/0.45)]">
      <div className="flex items-center gap-3 border-b border-default px-4 py-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-700 text-xs font-semibold text-white">SG</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">Sita Gurung</p>
          <p className="text-[11px] text-muted">WhatsApp · +977 98•• ••• •12</p>
        </div>
        <span className="rounded-full border border-default px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted">AI mode</span>
      </div>
      <div className="space-y-3 bg-surface-2/70 px-4 py-5 [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:16px_16px]">
        <p className="mx-auto w-fit rounded-full bg-surface px-2.5 py-0.5 text-[10px] text-muted shadow-sm">Today</p>
        <ChatBubble from="customer" time="21:47">Namaste! Do you have a double room this Friday? 2 adults 🙏</ChatBubble>
        <ChatBubble from="business" time="21:47" note="AI · from Room rates">Namaste Sita! Yes, a deluxe double is free this Friday at Rs 6,500 a night, breakfast included. Shall I ask the front desk to hold it?</ChatBubble>
        <VoiceNote length="0:07" transcript="Yes please. Can we check in early, around 10?" />
        <ChatBubble from="business" time="21:48" note="Handed to front desk" noteTone="person">Early check-in depends on the night before, so I&apos;ve passed this to our front desk. They&apos;ll confirm first thing tomorrow.</ChatBubble>
      </div>
    </div>
  );
}
