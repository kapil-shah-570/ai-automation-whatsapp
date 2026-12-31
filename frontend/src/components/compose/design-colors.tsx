'use client';
import { ColorField } from '@/components/ui';
import type { EmailDraft } from './compose-api';

type Colors = EmailDraft['colors'];

/** Own colours for one branded email. Nothing picked = the brand colour from Settings. */
export function DesignColors({ value, brandColor, onChange }: { value: Colors; brandColor: string; onChange: (c: Colors) => void }) {
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-2 text-sm font-medium">Your colours</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <ColorField label="Main colour" hint="Banner, buttons and links." value={value.main} fallback={brandColor} onChange={(main) => onChange({ ...value, main })} />
        <ColorField label="Text on banner and buttons" value={value.text} onChange={(text) => onChange({ ...value, text })} />
        <ColorField label="Background" hint="The page behind the email." value={value.background} fallback="#f4f5f7" onChange={(background) => onChange({ ...value, background })} />
      </div>
    </fieldset>
  );
}
