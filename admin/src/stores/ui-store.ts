import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UiState { theme: 'light' | 'dark' | 'system'; setTheme: (t: UiState['theme']) => void }
export const useUiStore = create<UiState>()(persist((set) => ({ theme: 'system', setTheme: (theme) => set({ theme }) }), { name: 'aba-admin-ui' }));
