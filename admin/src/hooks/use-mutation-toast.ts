'use client';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api-client';
import { toast } from '@/stores/toast-store';

/** useMutation with success/error toasts and cache invalidation. */
export function useMutationToast<TVars, TData = unknown>(fn: (v: TVars) => Promise<TData>, opts: { success?: string | ((d: TData) => string); invalidate?: QueryKey[]; onSuccess?: (d: TData, v: TVars) => void } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (d, v) => {
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(d) : opts.success);
      opts.invalidate?.forEach((k) => qc.invalidateQueries({ queryKey: k }));
      opts.onSuccess?.(d, v);
    },
    onError: (e) => toast.error('Action failed', errorMessage(e)),
  });
}
