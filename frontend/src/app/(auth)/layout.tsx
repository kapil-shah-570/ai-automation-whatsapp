import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { SiteLogo } from '@/components/marketing';
import { POLICY_LINKS } from '@/config/policies';

const AUTH_LINKS = POLICY_LINKS.filter((l) => ['/privacy-policy', '/terms', '/data-deletion'].includes(l.href));

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-app px-4 py-10">
      {/* Soft moving colour behind the card; decorative only. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="auth-grid absolute inset-0" />
        <div className="auth-blob -left-24 -top-24 h-80 w-80 bg-brand-400" />
        <div className="auth-blob -right-20 top-1/3 h-72 w-72 bg-sky-300 [animation-delay:-6s]" />
        <div className="auth-blob -bottom-28 left-1/4 h-80 w-80 bg-emerald-300 [animation-delay:-12s]" />
      </div>
      <div className="w-full max-w-md animate-rise">
        <div className="mb-6 flex justify-center"><SiteLogo /></div>
        <div className="rounded-2xl border border-default bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] p-6 shadow-xl shadow-slate-900/5 backdrop-blur-xl sm:p-8">{children}</div>
        <p className="mt-6 text-center text-sm"><Link href="/" className="inline-flex items-center gap-1 text-muted transition hover:-translate-x-0.5 hover:text-default"><ArrowLeft className="h-3.5 w-3.5" /> Back to website</Link></p>
        <nav aria-label="Legal" className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted">
          {AUTH_LINKS.map((l) => <Link key={l.href} href={l.href} className="underline-offset-4 hover:text-default hover:underline">{l.label}</Link>)}
        </nav>
      </div>
    </main>
  );
}
