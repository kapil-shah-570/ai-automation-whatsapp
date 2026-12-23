import { Container, Kicker } from '@/components/marketing';
import { ContactChannels } from './contact-channels';
import { ContactForm } from './contact-form';

/** The whole top of the page: who to talk to on the left, the form on the right. */
export function ContactHero() {
  return (
    <section className="border-b border-default">
      <Container className="grid gap-14 pb-20 pt-16 sm:pt-24 lg:grid-cols-[1fr_1.15fr] lg:gap-20">
        <div className="animate-rise">
          <Kicker>Contact</Kicker>
          <h1 className="mt-6 font-display text-[2.6rem] leading-[1.06] sm:text-6xl lg:text-[4.25rem] text-balance">Let&apos;s talk about your <em>business.</em></h1>
          <p className="mt-7 max-w-md text-lg leading-relaxed text-muted">Book a demo, ask about pricing, or tell us what you would like to automate. A real person reads every message.</p>
          <div className="mt-12"><ContactChannels /></div>
        </div>
        <div className="animate-rise [animation-delay:120ms] lg:pt-4"><ContactForm /></div>
      </Container>
    </section>
  );
}
