import { Section, SectionHeading } from '@/components/marketing';
import { SERVICES } from '../_lib/services-content';
import { ServiceRow } from './service-row';

/** Every service in depth, one row each. */
export function ServiceLedger() {
  return (
    <Section>
      <SectionHeading index="01" kicker="In detail" title={<>Eight services. <em>One account.</em></>} intro="Switch on what you need today and add more as you grow. Everything shares the same contacts, inbox and reports." />
      <div className="mt-16">{SERVICES.map((s, i) => <ServiceRow key={s.id} service={s} index={i} />)}</div>
    </Section>
  );
}
