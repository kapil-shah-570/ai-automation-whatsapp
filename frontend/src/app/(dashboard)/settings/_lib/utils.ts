import { useQuery } from '@tanstack/react-query';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { loadSession } from '@/lib/auth';
import type { OrgSettings } from '@/types/api';

export interface Org { _id: string; name: string; settings: OrgSettings }

export const useOrg = () => useQuery({ queryKey: ['organization'], queryFn: () => api.get<Org>('/organizations/current') });

export const useSaveOrg = () => useMutationToast((v: Record<string, unknown>) => api.patch<Org>('/organizations/current', v), { success: 'Settings saved', invalidate: [['organization']], onSuccess: () => loadSession() });
