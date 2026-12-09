import { cn } from '@/lib/utils';
export const Spinner = ({ className }: { className?: string }) => (
  <svg className={cn('h-5 w-5 animate-spin', className)} viewBox="0 0 24 24" fill="none" role="status" aria-label="Loading">
    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity=".25" strokeWidth="4" />
    <path d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
  </svg>
);
export const PageLoader = ({ label = 'Loading…' }: { label?: string }) => (
  <div className="flex h-48 items-center justify-center gap-3 text-muted"><Spinner />{label}</div>
);
