import { create } from 'zustand';
import type { Me } from '@/types/api';

interface AuthState {
  accessToken: string | null;
  me: Me | null;
  status: 'loading' | 'authenticated' | 'anonymous';
  setToken: (t: string | null) => void;
  setMe: (m: Me | null) => void;
  setStatus: (s: AuthState['status']) => void;
  clear: () => void;
}

/** Access token is kept in memory only (never localStorage); refresh token is an httpOnly cookie. */
export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  me: null,
  status: 'loading',
  setToken: (accessToken) => set({ accessToken }),
  setMe: (me) => set({ me }),
  setStatus: (status) => set({ status }),
  clear: () => set({ accessToken: null, me: null, status: 'anonymous' }),
}));
