import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { ButtonLink } from '../sections/button-link';
import { Container } from '../sections/container';
import { BackToTop } from './back-to-top';
import { Breadcrumbs } from './breadcrumbs';
import { DocsSearch } from './docs-search';
import { TableOfContents } from './table-of-contents';
import type { DocGroup } from './types';

/** Frame of the Help Center and the FAQ: title, topics on the left, search and answers on the right, a way to reach us at the end. */
export function DocsPage({ path, title, heading, intro, searchLabel, groups }: { path: string; title: string; heading: ReactNode; intro: string; searchLabel: string; groups: DocGroup[] }) {
  return (
    <div className="site-doc">
      <header className="border-b border-default">
        <Container className="pb-12 pt-10 sm:pb-16 sm:pt-14">
          <Breadcrumbs path={path} title={title} />
          <h1 className="mt-8 font-display text-[2.3rem] leading-[1.08] text-balance sm:text-5xl">{heading}</h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">{intro}</p>
        </Container>
      </header>
      <Container className="grid gap-10 py-12 sm:py-16 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-16">
        <TableOfContents items={groups.map(({ id, title: t }) => ({ id, title: t }))} />
        <div className="min-w-0">
          <DocsSearch groups={groups} label={searchLabel} />
          <div className="mt-16 flex flex-col gap-5 rounded-2xl border border-default bg-surface p-7 sm:flex-row sm:items-center sm:justify-between print:hidden">
            <div>
              <h2 className="text-lg font-semibold">Still need help?</h2>
              <p className="mt-1 text-muted">Tell us what you were doing and what you saw. Never send passwords, codes or access tokens.</p>
            </div>
            <ButtonLink href="/contact" className="shrink-0">Contact us <ArrowRight aria-hidden className="h-4 w-4" /></ButtonLink>
          </div>
        </div>
      </Container>
      <BackToTop />
    </div>
  );
}
