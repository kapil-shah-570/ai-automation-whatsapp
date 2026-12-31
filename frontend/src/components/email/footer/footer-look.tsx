'use client';
import { ColorField, Field, Select } from '@/components/ui';
import { cn } from '@/lib/utils';
import { FooterLogo } from './footer-logo';
import type { EmailFooter, FooterInfo } from './footer-api';

const STYLES = [
  ['simple', 'Simple', 'Small text under a thin line. Looks like a normal signature.'],
  ['branded', 'Branding', 'Your details on a coloured band. Pick any colour.'],
] as const;

/** How the footer looks: style, side, colour, logo. */
export function FooterLook({ value: f, brand, set }: { value: EmailFooter; brand: FooterInfo['brand']; set: (p: Partial<EmailFooter>) => void }) {
  const brandColor = /^#[0-9a-f]{6}$/i.test(brand.color ?? '') ? brand.color! : '#1a5fd0';
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Footer style">
        {STYLES.map(([k, title, sub]) => (
          <button key={k} type="button" role="radio" aria-checked={f.style === k} onClick={() => set({ style: k })}
            className={cn('rounded-lg border p-3 text-left transition', f.style === k ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-default hover:bg-surface-2')}>
            <span className="text-sm font-medium">{title}</span>
            <span className="mt-0.5 block text-xs text-muted">{sub}</span>
          </button>
        ))}
      </div>
      <Field label="Position"><Select value={f.align} onChange={(e) => set({ align: e.target.value as EmailFooter['align'] })}><option value="left">Text left, logo right</option><option value="right">Logo left, text right</option><option value="center">Center, logo on top</option></Select></Field>
      <div className="grid gap-4 xl:grid-cols-2">
        <ColorField label={f.style === 'branded' ? 'Band colour' : 'Link colour'} value={f.color} fallback={brandColor} onChange={(color) => set({ color })} />
        <ColorField label="Text colour" value={f.textColor} onChange={(textColor) => set({ textColor })} />
      </div>
      <FooterLogo value={f} hasBrandLogo={!!brand.logoUrl} set={set} />
    </div>
  );
}
