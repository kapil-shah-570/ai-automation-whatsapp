import { ArrowRight } from 'lucide-react';
import { ButtonLink } from './button-link';
import { Container } from './container';
import { StartLink } from './start-link';

/** Closing call to action on the dark band, set in large type. */
export function CtaSection({ title = <>Stop letting messages <em>wait</em>.</>, text = 'Connect WhatsApp and email, teach it your business, and let your customers get answers while you get your time back.' }: { title?: React.ReactNode; text?: string }) {
  return (
    <section className="bg-band text-band">
      <Container className="grid gap-10 py-24 sm:py-32 lg:grid-cols-[1.6fr_1fr] lg:items-end">
        <h2 className="font-display text-[2.6rem] leading-[1.06] sm:text-6xl text-balance">{title}</h2>
        <div>
          <p className="text-lg leading-relaxed text-band-muted">{text}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <StartLink variant="onBand" size="lg" icon={<ArrowRight className="h-4 w-4" />} />
            <ButtonLink href="/contact" variant="onBandGhost" size="lg">Talk to us</ButtonLink>
          </div>
        </div>
      </Container>
    </section>
  );
}
