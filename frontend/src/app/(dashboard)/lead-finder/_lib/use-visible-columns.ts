'use client';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { DEFAULT_COLUMNS } from './types';

// Which columns are shown is remembered in this browser.
const COLS_KEY = 'lead-finder-columns-v2'; // v2: services & hiring columns added
const subscribe = (cb: () => void) => { window.addEventListener('storage', cb); return () => window.removeEventListener('storage', cb); };
export const useVisibleColumns = () => {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(COLS_KEY), () => null);
  const cols = useMemo(() => { try { const v = JSON.parse(raw ?? 'null'); return Array.isArray(v) && v.length ? (v as string[]) : DEFAULT_COLUMNS; } catch { return DEFAULT_COLUMNS; } }, [raw]);
  const set = useCallback((next: string[]) => { localStorage.setItem(COLS_KEY, JSON.stringify(next)); window.dispatchEvent(new StorageEvent('storage')); }, []);
  return [cols, set] as const;
};
