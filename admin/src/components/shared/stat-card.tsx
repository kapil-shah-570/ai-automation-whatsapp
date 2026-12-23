import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { formatNumber } from '@/lib/utils';

export const StatCard = ({ label, value, hint, icon, badge }: { label: string; value?: number | string | null; hint?: ReactNode; icon?: ReactNode; badge?: ReactNode }) => (
  <Card className="p-4">
    <div className="flex items-start justify-between gap-2">
      <p className="text-sm text-muted">{label}</p>
      {icon && <span className="text-muted">{icon}</span>}
    </div>
    <p className="mt-2 text-2xl font-semibold tabular-nums">{typeof value === 'number' ? formatNumber(value) : value ?? '—'}</p>
    <div className="mt-1 flex items-center gap-2 text-xs text-muted">{badge}{hint}</div>
  </Card>
);
