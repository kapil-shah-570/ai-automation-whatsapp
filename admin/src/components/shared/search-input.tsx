'use client';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

/** Debounced search box. */
export const SearchInput = ({ value, onChange, placeholder = 'Search…', delay = 300 }: { value: string; onChange: (v: string) => void; placeholder?: string; delay?: number }) => {
  const [v, setV] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    // Sync when the parent resets the value (derived state, no effect needed).
    setPrev(value);
    setV(value);
  }
  useEffect(() => {
    if (v === value) return;
    const t = setTimeout(() => onChange(v), delay);
    return () => clearTimeout(t);
  }, [v, value, onChange, delay]);
  return (
    <div className="relative w-full max-w-xs">
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
      <Input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} className="pl-9" aria-label={placeholder} />
    </div>
  );
};
