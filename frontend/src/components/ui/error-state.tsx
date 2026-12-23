import { AlertCircle } from 'lucide-react';
import { errorMessage } from '@/lib/api-client';
import { Button } from './button';

/** Shown when data could not be loaded, with an optional retry. */
export const ErrorState = ({ error, onRetry }: { error: unknown; onRetry?: () => void }) => (
  <div role="alert" className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
    <AlertCircle className="h-8 w-8 text-red-500" />
    <p className="font-medium">Could not load data</p>
    <p className="max-w-md text-sm text-muted">{errorMessage(error)}</p>
    {onRetry && <Button variant="outline" size="sm" onClick={onRetry} className="mt-2">Try again</Button>}
  </div>
);
