'use client';
import { Field, Input, Textarea } from '@/components/ui';
import { SOCIALS, type EmailFooter } from './footer-api';

/** What the footer says. Empty boxes are left out of the email. */
export function FooterDetails({ value: f, set }: { value: EmailFooter; set: (p: Partial<EmailFooter>) => void }) {
  const text = (k: 'name' | 'tagline' | 'phone' | 'whatsapp' | 'email', max: number, placeholder: string) => (
    <Input value={f[k]} maxLength={max} placeholder={placeholder} onChange={(e) => set({ [k]: e.target.value })} />
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name">{text('name', 120, 'Acme Travels')}</Field>
        <Field label="Short line">{text('tagline', 200, 'Trips made easy')}</Field>
        <Field label="Phone">{text('phone', 40, '+977 98XXXXXXXX')}</Field>
        <Field label="WhatsApp number" hint="With country code.">{text('whatsapp', 40, '+977 98XXXXXXXX')}</Field>
        <Field label="Email">{text('email', 200, 'hello@example.com')}</Field>
      </div>
      <Field label="Websites" hint="Write one website on each line. Each one gets its own line in the footer.">
        <Textarea rows={3} value={f.websites.join('\n')} placeholder={'www.example.com\nshop.example.com'} onChange={(e) => set({ websites: e.target.value ? e.target.value.split('\n') : [] })} />
      </Field>
      <Field label="Address"><Textarea rows={2} maxLength={300} value={f.address} onChange={(e) => set({ address: e.target.value })} /></Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Social media links</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {SOCIALS.map(([k, label]) => <Input key={k} aria-label={`${label} link`} maxLength={300} placeholder={`${label} link`} value={f.social[k] ?? ''} onChange={(e) => set({ social: { ...f.social, [k]: e.target.value } })} />)}
        </div>
      </fieldset>
      <Field label="Small note at the end" hint="For example a privacy or legal line."><Textarea rows={2} maxLength={500} value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
    </div>
  );
}
