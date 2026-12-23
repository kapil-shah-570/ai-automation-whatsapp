'use client';
import { Copy } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui';
import { toast } from '@/stores/toast-store';

const copy = (v: string) => { navigator.clipboard.writeText(v); toast.success('Copied'); };

/** Read-only webhook address with a copy button. Each provider gives its own label and setup hint. */
export function WebhookUrlField({ url, label, hint }: { url: string; label: string; hint: string }) {
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2"><Input readOnly value={url} /><Button variant="outline" size="icon" onClick={() => copy(url)} aria-label="Copy webhook URL"><Copy className="h-4 w-4" /></Button></div>
    </Field>
  );
}
