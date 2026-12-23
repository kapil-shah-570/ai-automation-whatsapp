'use client';
import { useState, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { makeQueryClient } from '@/lib/query-client';
import { Toaster } from '@/components/ui/toaster';
import { ThemeSync } from './theme-sync';

export const Providers = ({ children }: { children: ReactNode }) => {
  const [qc] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={qc}>
      <ThemeSync />
      {children}
      <Toaster />
    </QueryClientProvider>
  );
};
