'use client';
import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';

/** Round button that appears after scrolling down a long page, and steps aside for the footer. */
export function BackToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 900 && window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 160);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  if (!show) return null;
  return (
    <button type="button" onClick={() => window.scrollTo({ top: 0 })} aria-label="Back to top" title="Back to top"
      className="fixed bottom-6 right-5 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-default bg-surface text-default shadow-lg transition hover:border-[var(--text)] print:hidden sm:right-8">
      <ArrowUp className="h-5 w-5" />
    </button>
  );
}
