'use client';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { useSignedIn } from '@/hooks/use-signed-in';
import { SITE } from '@/config/site';

/** Other ways to reach us. Email, phone and address appear only when set in the site settings. */
export function ContactChannels() {
  const signedIn = useSignedIn();
  const { email, phone, address, hours } = SITE.contact;
  const rows = [
    email && { label: 'Email', value: email, href: `mailto:${email}` },
    phone && { label: 'Phone & WhatsApp', value: phone, href: `tel:${phone.replace(/\s+/g, '')}` },
    address && { label: 'Office', value: address },
    { label: 'Hours', value: hours },
    { label: 'Reply time', value: 'Usually within one working day' },
  ].filter(Boolean) as { label: string; value: string; href?: string }[];

  return (
    <div>
      <dl className="border-t border-default">
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[140px_1fr] gap-4 border-b border-default py-4 text-[15px]">
            <dt className="pt-0.5 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{r.label}</dt>
            <dd>{r.href ? <a href={r.href} className="break-words underline decoration-[var(--border)] underline-offset-4 hover:decoration-current">{r.value}</a> : r.value}</dd>
          </div>
        ))}
      </dl>
      <Link href={signedIn ? '/dashboard' : '/login'} className="group mt-8 flex items-center justify-between rounded-2xl border border-default p-5 transition hover:border-[var(--text)]">
        <span>
          <span className="block font-medium">{signedIn ? 'You are signed in' : 'Already a customer?'}</span>
          <span className="text-sm text-muted">{signedIn ? 'Open your dashboard.' : 'Sign in to reach your workspace and team.'}</span>
        </span>
        <ArrowUpRight className="h-5 w-5 text-muted transition group-hover:text-default" />
      </Link>
    </div>
  );
}
