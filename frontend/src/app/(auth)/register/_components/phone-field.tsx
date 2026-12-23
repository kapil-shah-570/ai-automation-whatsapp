'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Phone, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DIAL_COUNTRIES, type DialCountry } from '@/lib/dial-codes';

/** 🇳🇵 from "NP" (regional indicator letters; shows as letters where the system has no flag font). */
export const flagOf = (iso: string) => String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

/** The country whose dial code starts a "+…" number, longest code first (so +977 wins over +9…). */
const countryFromPlus = (value: string, current: string): DialCountry | undefined => {
  const digits = value.replace(/\D/g, '');
  if (!value.trim().startsWith('+') || !digits) return undefined;
  const matches = DIAL_COUNTRIES.filter((c) => digits.startsWith(c.dial)).sort((a, b) => b.dial.length - a.dial.length);
  // Several countries share +1: keep the chosen one when it fits.
  return matches.find((c) => c.iso === current && c.dial === matches[0]?.dial) ?? matches[0];
};

interface Props {
  id?: string;
  country: string;
  phone: string;
  onCountry: (iso: string) => void;
  onPhone: (value: string) => void;
  onBlur?: () => void;
  error?: string;
}

export function PhoneField({ id: idProp, country, phone, onCountry, onPhone, onBlur, error }: Props) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const numberInput = useRef<HTMLInputElement>(null);
  const selected = DIAL_COUNTRIES.find((c) => c.iso === country) ?? DIAL_COUNTRIES[0]!;

  const list = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, '');
    if (!q) return DIAL_COUNTRIES;
    return DIAL_COUNTRIES.filter((c) => c.name.toLowerCase().includes(q) || c.iso.toLowerCase() === q || c.dial.startsWith(q));
  }, [query]);

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const toggle = () => {
    if (!open) setActive(Math.max(0, DIAL_COUNTRIES.findIndex((c) => c.iso === country)));
    setQuery('');
    setOpen(!open);
  };

  const choose = (c: DialCountry) => {
    onCountry(c.iso);
    setOpen(false);
    setQuery('');
    numberInput.current?.focus();
  };

  const typed = (value: string) => {
    const match = countryFromPlus(value, country);
    if (match && match.iso !== country) onCountry(match.iso);
    onPhone(value);
  };

  const digits = phone.replace(/\D/g, '');
  // "+977 98…" and "977 98…" (code typed without +) both drop the code; a local "098…" drops the trunk 0.
  const withCode = phone.trim().startsWith('+') || (digits.length > 10 && digits.startsWith(selected.dial) && digits.length - selected.dial.length >= 7);
  const national = withCode ? digits.slice(selected.dial.length) : digits.replace(/^0+/, '');
  const looksComplete = national.length >= 7 && national.length <= 13;

  return (
    <div ref={wrap} className="relative">
      <div
        className={cn(
          'flex h-10 items-stretch rounded-lg border bg-surface transition focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20',
          error ? 'border-red-500' : 'border-default',
        )}
      >
        <button
          type="button"
          aria-label={`Country code: ${selected.name} +${selected.dial}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={toggle}
          className="flex shrink-0 items-center gap-1.5 rounded-l-lg border-r border-default px-2.5 text-sm transition hover:bg-surface-2"
        >
          <span className="text-base leading-none">{flagOf(selected.iso)}</span>
          <span className="font-medium tabular-nums">+{selected.dial}</span>
          <ChevronDown className={cn('h-3.5 w-3.5 text-muted transition-transform duration-200', open && 'rotate-180')} />
        </button>
        <div className="relative flex min-w-0 flex-1 items-center">
          <Phone className="pointer-events-none absolute left-3 h-4 w-4 text-muted" />
          <input
            ref={numberInput}
            id={id}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder={selected.iso === 'NP' ? '98XXXXXXXX' : 'Mobile number'}
            value={phone}
            onChange={(e) => typed(e.target.value)}
            onBlur={onBlur}
            aria-invalid={error ? true : undefined}
            className="h-full w-full min-w-0 rounded-r-lg bg-transparent pl-9 pr-9 text-sm text-default placeholder:text-muted focus:outline-none"
          />
          <Check className={cn('pointer-events-none absolute right-3 h-4 w-4 text-emerald-500 transition-all duration-300', looksComplete && !error ? 'scale-100 opacity-100' : 'scale-50 opacity-0')} />
        </div>
      </div>

      {open && (
        <div className="animate-fade-down absolute left-0 right-0 z-20 mt-1.5 overflow-hidden rounded-xl border border-default bg-surface shadow-xl">
          <div className="relative border-b border-default">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              ref={search}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(list.length - 1, a + 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
                else if (e.key === 'Enter') { e.preventDefault(); const c = list[active]; if (c) choose(c); }
                else if (e.key === 'Escape') { setOpen(false); numberInput.current?.focus(); }
              }}
              placeholder="Search country or code"
              aria-label="Search country"
              className="h-10 w-full bg-transparent pl-9 pr-3 text-sm text-default placeholder:text-muted focus:outline-none"
            />
          </div>
          <ul role="listbox" aria-label="Countries" className="max-h-56 overflow-y-auto py-1">
            {list.length === 0 && <li className="px-3 py-2 text-sm text-muted">No country found. Type the full number with + instead.</li>}
            {list.map((c, i) => (
              <li
                key={c.iso}
                role="option"
                aria-selected={c.iso === country}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => { e.preventDefault(); choose(c); }}
                ref={(el) => { if (i === active && el) el.scrollIntoView?.({ block: 'nearest' }); }}
                className={cn('flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-sm', i === active && 'bg-surface-2')}
              >
                <span className="text-base leading-none">{flagOf(c.iso)}</span>
                <span className="flex-1 truncate">{c.name}</span>
                <span className="tabular-nums text-muted">+{c.dial}</span>
                {c.iso === country && <Check className="h-3.5 w-3.5 text-brand-600" />}
              </li>
            ))}
          </ul>
        </div>
      )}

      {error ? (
        <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>
      ) : (
        <p className="mt-1 text-xs text-muted">
          {national ? <>Saved as <span className="font-medium tabular-nums text-default">+{selected.dial} {national}</span></> : 'Used to reach you about your account.'}
        </p>
      )}
    </div>
  );
}
