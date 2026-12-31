'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { AccountDetail, AccountWork, WorkPeriod, AdminOverview, DataInventory, Platform, Presence, RolesInfo, UsageReport, UserUsage } from './types';
import { toQuery } from '@/lib/utils';

/** Team overview for a period (days). Shared by every admin page; cached per period. */
export const useAdminOverview = (days = 7) => useQuery({ queryKey: ['admin-overview', days], queryFn: () => api.get<AdminOverview>(`/admin/overview?days=${days}`) });
export const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: () => api.get<RolesInfo>('/roles') });

export interface UsageQuery { from: string; to: string; userId?: string; channel?: string }
export const useUsage = (q: UsageQuery) => useQuery({ queryKey: ['admin-usage', q], queryFn: () => api.get<UsageReport>(`/admin/usage${toQuery({ ...q })}`) });
export const useUserUsage = (userId: string, q: { from: string; to: string }) =>
  useQuery({ queryKey: ['admin-user-usage', userId, q], queryFn: () => api.get<UserUsage>(`/admin/users/${userId}/usage${toQuery({ ...q })}`) });

export const useAccount = (id: string) => useQuery({ queryKey: ['admin-account', id], queryFn: () => api.get<AccountDetail>(`/admin/accounts/${id}`) });
export const useAccountWork = (id: string, q: { from: string; to: string; period: WorkPeriod }) =>
  useQuery({ queryKey: ['admin-account-work', id, q], queryFn: () => api.get<AccountWork>(`/admin/accounts/${id}/work${toQuery({ ...q })}`), placeholderData: keepPreviousData });

/** How many signups wait for the platform owner. */
export const useWaitingSignups = (enabled: boolean) => useQuery({ queryKey: ['admin-signups', 'waiting'], queryFn: async () => (await api.list('/admin/signups?status=pending&limit=1')).meta.total, enabled, refetchInterval: 60_000 });

/** Who is working: refreshed every minute so "online now" stays current. */
export const usePresence = (days = 30) => useQuery({ queryKey: ['admin-presence', days], queryFn: () => api.get<Presence>(`/admin/presence?days=${days}`), refetchInterval: 60_000 });
export const useDataInventory = () => useQuery({ queryKey: ['admin-data'], queryFn: () => api.get<DataInventory>('/admin/data') });
export const usePlatform = (enabled: boolean) => useQuery({ queryKey: ['admin-platform'], queryFn: () => api.get<Platform>('/admin/platform'), enabled, refetchInterval: 60_000 });
