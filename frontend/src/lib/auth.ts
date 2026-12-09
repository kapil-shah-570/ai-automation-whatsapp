import { api, refreshAccessToken } from './api-client';
import { useAuthStore } from '@/stores/auth-store';
import type { Me, User } from '@/types/api';

export const loadSession = async () => {
  const s = useAuthStore.getState();
  const token = s.accessToken ?? (await refreshAccessToken());
  if (!token) return s.clear();
  try {
    const me = await api.get<Me>('/auth/me');
    s.setMe(me);
    s.setStatus('authenticated');
  } catch {
    s.clear();
  }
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
