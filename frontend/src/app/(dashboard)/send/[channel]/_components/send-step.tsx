'use client';
import { Card, CardBody } from '@/components/ui';

export const SendStep = ({ n, title, icon, children }: { n: number; title: string; icon: React.ReactNode; children: React.ReactNode }) => (
  <Card><CardBody className="space-y-4">
    <div className="flex items-center gap-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">{n}</span>
      <span className="text-muted">{icon}</span>
      <h2 className="text-lg font-semibold">{title}</h2>
    </div>
    {children}
  </CardBody></Card>
);
