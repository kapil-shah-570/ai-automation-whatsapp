'use client';
import { Button } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { HEALTH_KEY } from './health-api';

/** One click to correct a typing mistake, e.g. gmial.com to gmail.com. */
export function FixAddressButton({ customerId, suggestion }: { customerId: string; suggestion: string }) {
  const fix = useMutationToast(() => api.patch(`/customers/${customerId}`, { email: suggestion }), {
    success: `Changed to ${suggestion}`, invalidate: [HEALTH_KEY, ['customers'], ['customer', customerId], ['contact-addresses']],
  });
  return <Button size="sm" variant="outline" loading={fix.isPending} onClick={() => fix.mutate(undefined)}>Use {suggestion}</Button>;
}
