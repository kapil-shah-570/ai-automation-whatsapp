'use client';
import { useState } from 'react';
import { Button, Textarea } from '@/components/ui';

export function TextSetting({ label, value, onSave, saving, rows, placeholder, disabled }: { label?: string; value: string; onSave: (v: string) => void; saving: boolean; rows: number; placeholder?: string; disabled?: boolean }) {
  const [v, setV] = useState(value);
  return (
    <div className="space-y-2">
      {label && <p className="text-sm font-medium">{label}</p>}
      <Textarea rows={rows} value={v} placeholder={placeholder} disabled={disabled} onChange={(e) => setV(e.target.value)} maxLength={500} />
      {!disabled && v !== value && <Button size="sm" onClick={() => onSave(v.trim())} loading={saving}>Save</Button>}
    </div>
  );
}
