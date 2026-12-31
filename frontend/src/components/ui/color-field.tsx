'use client';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Field } from './field';
import { Input } from './input';

interface Props { label: string; value: string; onChange: (hex: string) => void; /** The colour used while nothing is picked. Not given: "Automatic". */ fallback?: string; hint?: string; className?: string }

/** Picks any colour: from the colour box or by writing its code. Empty means the default colour. */
export const ColorField = ({ label, value, onChange, fallback, hint, className }: Props) => {
  const [typing, setTyping] = useState<string | null>(null);
  const write = (v: string) => {
    const hex = v.trim() && !v.trim().startsWith('#') ? `#${v.trim()}` : v.trim();
    setTyping(v);
    if (!hex || /^#[0-9a-f]{6}$/i.test(hex)) onChange(hex.toLowerCase());
  };
  return (
    <div className={cn('flex items-start gap-2', className)}>
      <input type="color" aria-label={`Pick ${label.toLowerCase()}`} value={value || fallback || '#ffffff'} onChange={(e) => { setTyping(null); onChange(e.target.value); }} className="mt-6 h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-default bg-surface p-1" />
      <Field label={label} hint={hint} className="min-w-0 flex-1">
        <Input value={typing ?? value} maxLength={7} placeholder={fallback ? `Default ${fallback}` : 'Automatic'} onChange={(e) => write(e.target.value)} onBlur={() => setTyping(null)} />
      </Field>
      {value && <button type="button" onClick={() => { setTyping(null); onChange(''); }} aria-label={`Reset ${label.toLowerCase()}`} className="mt-8 text-xs text-muted underline">Reset</button>}
    </div>
  );
};
