'use client';
import { useCallback, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { toQuery } from '@/lib/utils';

/** Paginated list state + query. Filters are merged into the query string. */
export function usePagedList<T>(key: string, path: string, initial: Record<string, unknown> = {}, limit = 20) {
  const [params, setParams] = useState<Record<string, unknown>>({ page: 1, limit, ...initial });
  const query = useQuery({
    queryKey: [key, params],
    queryFn: () => api.list<T>(`${path}${toQuery(params)}`),
    placeholderData: keepPreviousData,
  });
  const set = useCallback((patch: Record<string, unknown>) => setParams((p) => ({ ...p, page: 1, ...patch })), []);
  const setPage = useCallback((page: number) => setParams((p) => ({ ...p, page })), []);
  return { params, set, setPage, rows: query.data?.data, meta: query.data?.meta, ...query };
}
