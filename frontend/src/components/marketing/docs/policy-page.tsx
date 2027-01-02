import type { ReactNode } from 'react';
import { POLICIES_UPDATED } from '@/config/policies';
import { Container } from '../sections/container';
import { BackToTop } from './back-to-top';
import { Breadcrumbs } from './breadcrumbs';
import { PrintButton } from './print-button';
import { RelatedPolicies } from './related-policies';
import { RichText } from './rich-text';
import { TableOfContents } from './table-of-contents';
import type { DocSection } from './types';

const updated = new Date(POLICIES_UPDATED).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Frame of every policy: title, last updated, contents on the left, numbered sections on the right. `action` sits under the intro. */
export function PolicyPage({ path, title, intro, sections, action }: { path: string; title: string; intro: string; sections: DocSection[]; action?: ReactNode }) {
  return (
    <article className="site-doc">
      <header className="border-b border-default">
        <Container className="pb-12 pt-10 sm:pb-16 sm:pt-14">
          <Breadcrumbs path={path} title={title} />
          <h1 className="mt-8 font-display text-[2.3rem] leading-[1.08] text-balance sm:text-5xl">{title}</h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">{intro}</p>
          {action && <div className="mt-8">{action}</div>}
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
            <p>Last updated: <time dateTime={POLICIES_UPDATED} className="text-default">{updated}</time></p>
            <PrintButton />
          </div>
        </Container>
      </header>
      <Container className="grid gap-10 py-12 sm:py-16 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-16 print:block">
        <TableOfContents items={sections.map(({ id, title: t }) => ({ id, title: t }))} />
        <div className="min-w-0 max-w-3xl">
          <div className="space-y-12">
            {sections.map((s, i) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} className="scroll-mt-24">
                <h2 id={`${s.id}-title`} className="mb-4 font-display text-2xl leading-snug">{i + 1}. {s.title}</h2>
                <RichText blocks={s.body} />
              </section>
            ))}
          </div>
          <RelatedPolicies current={path} />
        </div>
      </Container>
      <BackToTop />
    </article>
  );
}
