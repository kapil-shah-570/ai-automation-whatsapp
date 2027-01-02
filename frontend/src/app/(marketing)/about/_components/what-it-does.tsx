import { ArrowLink, Section, SectionHeading } from '@/components/marketing';
import { CAPABILITIES } from '../_lib/about-content';

/** The problems it solves and the part of the product that solves each one. */
export function WhatItDoes() {
  return (
    <Section>
      <SectionHeading index="06" kicker="What it does" title={<>Everyday problems, <em>solved.</em></>} intro="Each part works on its own, and they share the same contacts, consent and history." />
      <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {CAPABILITIES.map((c) => (
          <div key={c.title} className="flex flex-col border-t border-[var(--text)] pt-6">
            <h3 className="text-xl font-medium">{c.title}</h3>
            <p className="mt-3 text-[15px] leading-relaxed"><span className="font-medium">The problem:</span> <span className="text-muted">{c.problem}</span></p>
            <p className="mb-5 mt-2 text-[15px] leading-relaxed"><span className="font-medium">What we do:</span> <span className="text-muted">{c.text}</span></p>
            <ArrowLink href={c.href} className="mt-auto w-fit">Learn more<span className="sr-only"> about {c.title}</span></ArrowLink>
          </div>
        ))}
      </div>
    </Section>
  );
}
