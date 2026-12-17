'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Checkbox, Field, Input, Select } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { IMPORT_FIELD_LABELS } from '@/constants/crm';
import { useAuthStore } from '@/stores/auth-store';
import type { CustomerImport } from '@/types/api';

export function MappingStep({ imp }: { imp: CustomerImport }) {
  const fields = useQuery({ queryKey: ['import-fields'], queryFn: () => api.get<{ standard: string[]; custom: { key: string; label: string }[] }>('/imports/fields') });
  const defaultCountry = useAuthStore((s) => s.me?.organization.settings.defaultCountry ?? '');
  const [mapping, setMapping] = useState<Record<string, string>>(imp.suggestedMapping ?? {});
  const [opts, setOpts] = useState({ duplicateStrategy: 'skip', defaultCountry, tags: '', source: 'import', consentWhatsapp: 'unknown', consentEmail: 'unknown', consentConfirmed: false });
  const qc = useQueryClient();
  const start = useMutationToast(() => api.post(`/imports/${imp._id}/start`, {
    mapping, options: { ...opts, defaultCountry: opts.defaultCountry || undefined, tags: opts.tags.split(',').map((t) => t.trim()).filter(Boolean) },
  }), { success: 'Import started', invalidate: [['import', imp._id], ['imports']], onSuccess: () => qc.invalidateQueries({ queryKey: ['customers'] }) });
  const cancel = useMutationToast(() => api.post(`/imports/${imp._id}/cancel`), { success: 'Import cancelled', invalidate: [['import', imp._id], ['imports']] });
  const mapped = Object.values(mapping);
  const hasContact = mapped.includes('phone') || mapped.includes('email');
  const optedIn = opts.consentWhatsapp === 'opted_in' || opts.consentEmail === 'opted_in';
  return (
    <div className="space-y-6">
      <div>
        <h4 className="mb-2 font-medium">1. Map columns</h4>
        <div className="overflow-x-auto rounded-lg border border-default">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-xs text-muted uppercase"><tr><th className="px-3 py-2 text-left">Column</th><th className="px-3 py-2 text-left">Maps to</th><th className="px-3 py-2 text-left">Sample values</th></tr></thead>
            <tbody className="divide-y divide-[var(--border)]">
              {imp.headers.map((h) => (
                <tr key={h}>
                  <td className="px-3 py-2 font-medium">{h}</td>
                  <td className="px-3 py-2">
                    <Select className="w-52" aria-label={`Map ${h}`} value={mapping[h] ?? 'ignore'} onChange={(e) => setMapping({ ...mapping, [h]: e.target.value })}>
                      <option value="ignore">— Ignore —</option>
                      <optgroup label="Standard fields">{fields.data?.standard.map((f) => <option key={f} value={f} disabled={mapped.includes(f) && mapping[h] !== f}>{IMPORT_FIELD_LABELS[f] ?? f}</option>)}</optgroup>
                      {!!fields.data?.custom.length && <optgroup label="Custom fields">{fields.data.custom.map((f) => <option key={f.key} value={`custom:${f.key}`}>{f.label}</option>)}</optgroup>}
                      <optgroup label="New custom field"><option value={`custom:${h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 50) || 'field'}`}>Store as custom field</option></optgroup>
                    </Select>
                  </td>
                  <td className="max-w-xs truncate px-3 py-2 text-xs text-muted">{imp.preview?.slice(0, 3).map((r) => r[h]).filter(Boolean).join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!hasContact && <p className="mt-2 text-sm text-red-600">Map at least one column to Phone or Email.</p>}
      </div>
      <div>
        <h4 className="mb-2 font-medium">2. Options</h4>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Existing customers (same phone/email)"><Select value={opts.duplicateStrategy} onChange={(e) => setOpts({ ...opts, duplicateStrategy: e.target.value })}><option value="skip">Skip</option><option value="update">Update with file values</option></Select></Field>
          <Field label="Default country" hint="For numbers without a country code"><Input maxLength={2} value={opts.defaultCountry} onChange={(e) => setOpts({ ...opts, defaultCountry: e.target.value.toUpperCase() })} /></Field>
          <Field label="Add tags" hint="Comma-separated"><Input value={opts.tags} onChange={(e) => setOpts({ ...opts, tags: e.target.value })} /></Field>
          <Field label="Source"><Input value={opts.source} onChange={(e) => setOpts({ ...opts, source: e.target.value })} /></Field>
        </div>
      </div>
      <div>
        <h4 className="mb-2 font-medium">3. Consent</h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="WhatsApp consent for new contacts"><Select value={opts.consentWhatsapp} onChange={(e) => setOpts({ ...opts, consentWhatsapp: e.target.value })}><option value="unknown">Unknown (no messages until opt-in)</option><option value="opted_in">Opted in</option></Select></Field>
          <Field label="Email consent for new contacts"><Select value={opts.consentEmail} onChange={(e) => setOpts({ ...opts, consentEmail: e.target.value })}><option value="unknown">Unknown</option><option value="opted_in">Opted in</option></Select></Field>
        </div>
        {optedIn && (
          <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/40">
            <Checkbox checked={opts.consentConfirmed} onChange={(e) => setOpts({ ...opts, consentConfirmed: e.target.checked })} label="I confirm these contacts gave documented opt-in consent to receive messages on the selected channels." />
          </div>
        )}
      </div>
      <h4 className="font-medium">Preview (first {imp.preview?.length} rows)</h4>
      <div className="max-h-64 overflow-auto rounded-lg border border-default">
        <table className="w-full text-xs"><thead className="sticky top-0 bg-surface-2"><tr>{imp.headers.map((h) => <th key={h} className="px-2 py-1.5 text-left whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-[var(--border)]">{imp.preview?.map((r, i) => <tr key={i}>{imp.headers.map((h) => <td key={h} className="px-2 py-1 whitespace-nowrap">{r[h]}</td>)}</tr>)}</tbody></table>
      </div>
      <div className="flex gap-2">
        <Button onClick={() => start.mutate(undefined)} loading={start.isPending} disabled={!hasContact || (optedIn && !opts.consentConfirmed)}>Start import</Button>
        <Button variant="outline" onClick={() => cancel.mutate(undefined)}>Discard</Button>
      </div>
    </div>
  );
}
