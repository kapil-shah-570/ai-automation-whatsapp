import { api, ApiError, refreshAccessToken } from './api-client';
import { useAuthStore } from '@/stores/auth-store';
import type { Me, User } from '@/types/api';

/** Opens the session. While the server cannot answer (a restart or update), keeps trying for about half a minute first. */
export const loadSession = async (): Promise<void> => {
  for (let wait = 1000; ; wait *= 2) {
    try { return await openSession(); } catch (err) {
      const over = err instanceof ApiError && [401, 403, 404].includes(err.status);
      if (over || wait > 16_000) return useAuthStore.getState().clear();
      await new Promise((r) => setTimeout(r, wait));
    }
  }
};

const openSession = async () => {
  const s = useAuthStore.getState();
  const token = s.accessToken ?? (await refreshAccessToken());
  if (!token) return s.clear();
  const me = await api.get<Me>('/auth/me');
  s.setMe(me);
  s.setStatus('authenticated');
};

export const startSession = async (r: { accessToken: string; user: User }) => {
  useAuthStore.getState().setToken(r.accessToken);
  await loadSession();
};

export const logout = async () => {
  try {
    await api.post('/auth/logout');
  } finally {
    useAuthStore.getState().clear();
  }
};
