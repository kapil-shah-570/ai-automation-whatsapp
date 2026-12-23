import { Callout } from './callout';
import { ChatMock } from './mocks/chat-mock';

const NOTES = [
  { label: 'Understood', text: 'Booking enquiry · Nepali greeting, English question', tone: 'ink' as const },
  { label: '92% sure → sent', text: 'Rate taken from your trained answer “Room rates”.', tone: 'brand' as const },
  { label: 'Unsure → person', text: 'Early check-in needs the front desk. The customer is told.', tone: 'amber' as const },
];

/**
 * The conversation, with notes on what the AI understood and decided.
 * The notes sit in a row under the chat, so they never cover the conversation or the headline.
 */
export function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-[440px] lg:mr-0">
      <div aria-hidden className="absolute -inset-10 -z-10 rounded-full bg-[radial-gradient(closest-side,var(--color-brand-100),transparent)] opacity-70 dark:bg-[radial-gradient(closest-side,rgb(29_94_241/0.18),transparent)]" />
      <ChatMock />
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {NOTES.map((n, i) => (
          <Callout key={n.label} label={n.label} text={n.text} tone={n.tone} style={{ animationDelay: `${400 + i * 200}ms` }}
            className="animate-rise" />
        ))}
      </div>
    </div>
  );
}
