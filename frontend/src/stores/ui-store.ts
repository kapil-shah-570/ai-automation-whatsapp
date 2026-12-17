import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UiState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  theme: 'light' | 'dark' | 'system';
  moreToolsOpen: boolean;
  toggleMoreTools: () => void;
  toggleSidebar: () => void;
  setMobileNav: (v: boolean) => void;
  setTheme: (t: UiState['theme']) => void;
}
export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      mobileNavOpen: false,
      theme: 'system',
      moreToolsOpen: false,
      toggleMoreTools: () => set((s) => ({ moreToolsOpen: !s.moreToolsOpen })),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setMobileNav: (mobileNavOpen) => set({ mobileNavOpen }),
      setTheme: (theme) => set({ theme }),
    }),
    { name: 'aba-ui', partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed, theme: s.theme, moreToolsOpen: s.moreToolsOpen }) },
  ),
);
