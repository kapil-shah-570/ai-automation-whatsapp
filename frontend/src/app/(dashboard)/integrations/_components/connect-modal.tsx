'use client';
import { useState } from 'react';
import { CheckCircle2, ChevronDown, XCircle } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { Integration, IntegrationCatalogItem, IntegrationField } from '@/types/api';
import { ConnectionField } from './connection-field';
import { PresetPicker } from './preset-picker';
import { SetupSteps } from './setup-steps';

type Value = string | boolean;

/** Picks the preset whose values match the saved settings (or the first one for a new connection). */
const initialPreset = (def: IntegrationCatalogItem, existing?: Integration) => {
  if (!def.presets.length) return '';
  if (!existing) return def.presets[0]!.key;
  const match = def.presets.find((p) => Object.keys(p.values).length && Object.entries(p.values).every(([k, v]) => String(existing.config?.[k] ?? '') === String(v)));
  return match?.key ?? def.presets.find((p) => p.key === 'other')?.key ?? def.presets[0]!.key;
};

/**
 * Connect form built from the provider's field list: only the essentials are shown,
 * technical/optional fields sit under "More options", and presets fill in server settings.
 */
export function ConnectModal({ def, existing, onClose }: { def: IntegrationCatalogItem; existing?: Integration; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, Value>>(() => Object.fromEntries(
    def.fields.filter((f) => !f.secret).map((f) => {
      const v = existing?.config?.[f.key];
      return [f.key, f.type === 'toggle' ? v === true || v === 'true' : v === undefined || v === null ? '' : f.type === 'date' ? String(v).slice(0, 10) : String(v)];
    }),
  ));
  const [presetKey, setPresetKey] = useState(() => initialPreset(def, existing));
  const [showMore, setShowMore] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const preset = def.presets.find((p) => p.key === presetKey);
  const asked = new Set(preset?.ask ?? []);
  const setByPreset = (f: IntegrationField) => !!preset && f.key in preset.values && !asked.has(f.key);
  const main = def.fields.filter((f) => !setByPreset(f) && (!f.advanced || asked.has(f.key)));
  const more = def.fields.filter((f) => !setByPreset(f) && f.advanced && !asked.has(f.key));
  const missing = main.filter((f) => f.required && !(f.secret && existing?.maskedCredentials?.[f.key]) && !String(values[f.key] ?? '').trim());
  const set = (key: string) => (v: Value) => setValues((s) => ({ ...s, [key]: v }));

  const save = useMutationToast(() => {
    const credentials: Record<string, unknown> = {};
    const config: Record<string, unknown> = {};
    for (const f of def.fields) {
      const raw = setByPreset(f) ? preset!.values[f.key] : values[f.key];
      if (raw === undefined || raw === '') continue;
      const v = f.type === 'number' ? Number(raw) : f.type === 'toggle' ? raw === true || raw === 'true' : typeof raw === 'string' ? raw.trim() : raw;
      (f.secret ? credentials : config)[f.key] = v;
    }
    return api.put<{ test: { ok: boolean; message: string } }>(`/integrations/${def.provider}`, { accountKey: existing?.accountKey, credentials, config });
  }, {
    invalidate: [['integrations']],
    onSuccess: (r) => {
      setResult(r.test);
      if (r.test.ok) { toast.success('Connected', r.test.message); onClose(); }
    },
  });

  const renderFields = (fields: IntegrationField[]) => fields.map((f) => (
    <div key={f.key} className={cn(f.type === 'toggle' && 'sm:col-span-2')}>
      <ConnectionField field={f} value={values[f.key]} storedSecret={existing?.maskedCredentials?.[f.key]} onChange={set(f.key)} />
    </div>
  ));

  return (
    <Modal open onClose={onClose} size="lg" title={`${existing ? 'Update' : 'Connect'} ${def.label}`} description={def.description}
      footer={<>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={() => { setResult(null); save.mutate(undefined); }} loading={save.isPending} disabled={missing.length > 0} title={missing.length ? `Fill in: ${missing.map((f) => f.label).join(', ')}` : undefined}>Save & test</Button>
      </>}>
      <div className="space-y-5">
        <SetupSteps steps={def.steps} defaultOpen={!existing} />
        <PresetPicker presets={def.presets} value={presetKey} onChange={setPresetKey} />
        <div className="grid gap-4 sm:grid-cols-2">{renderFields(main)}</div>
        {more.length > 0 && (
          <div className="rounded-xl border border-default">
            <button type="button" onClick={() => setShowMore((s) => !s)} aria-expanded={showMore} className="flex w-full items-center justify-between px-4 py-2.5 text-sm text-muted hover:text-default">
              More options (optional) <ChevronDown className={cn('h-4 w-4 transition', showMore && 'rotate-180')} />
            </button>
            {showMore && <div className="grid gap-4 border-t border-default p-4 sm:grid-cols-2">{renderFields(more)}</div>}
          </div>
        )}
        {result && !result.ok && (
          <div className="flex gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-200">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Saved, but the connection test failed: {result.message}<br /><span className="text-xs opacity-80">Check the details against the steps above and press &quot;Save &amp; test&quot; again.</span></span>
          </div>
        )}
        {result?.ok && <p className="flex items-center gap-2 text-sm text-green-700"><CheckCircle2 className="h-4 w-4" />{result.message}</p>}
      </div>
    </Modal>
  );
}
