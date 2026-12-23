import { Spinner } from './spinner';

/** Full-section loading state. */
export const PageLoader = ({ label = 'Loading…' }: { label?: string }) => (
  <div className="flex h-48 items-center justify-center gap-3 text-muted"><Spinner />{label}</div>
);
