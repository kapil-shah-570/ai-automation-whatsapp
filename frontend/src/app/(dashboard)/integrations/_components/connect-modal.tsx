'use client';
import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, Info, Loader2, XCircle } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { Integration, IntegrationCatalogItem, IntegrationField, IntegrationPreset, MailDetectResult, MailSettings } from '@/types/api';
import { ConnectionField } from './connection-field';
import { PresetPicker } from './preset-picker';
import { SetupSteps } from './setup-steps';

type Value = string | boolean;

/** Picks the preset whose values match the saved settings (or the first one for a new connection). */
const initialPreset = (def: IntegrationCatalogItem, existing?: Integration) => {
  if (!def.presets.length) return '';
  if (!existing) return def.presets[0]!.key;
  // Values the person may change (asked) do not count; the option that matches on most settings wins.
  const fixed = (p: IntegrationPreset) => Object.entries(p.values).filter(([k]) => !p.ask?.includes(k) && !def.fields.find((f) => f.key === k)?.secret);
  const match = def.presets
    .filter((p) => fixed(p).length && fixed(p).every(([k, v]) => String(existing.config?.[k] ?? '') === String(v)))
    .sort((a, b) => fixed(b).length - fixed(a).length)[0];
  return match?.key ?? def.presets.find((p) => p.key === 'other')?.key ?? def.presets[0]!.key;
};

/** Values an option suggests for fields the person can still change. */
const suggested = (p?: IntegrationPreset) => Object.fromEntries(Object.entries(p?.values ?? {}).filter(([k]) => p?.ask?.includes(k)));

/** Which part of a mail lookup fills this form, and the field holding the address. */
const MAIL_FORMS: Record<string, { part: 'smtp' | 'inbox'; address: string }> = { smtp: { part: 'smtp', address: 'fromEmail' }, mailbox: { part: 'inbox', address: 'address' } };

/**
 * Connect form built from the provider's field list: only the essentials are shown,
 * technical/optional fields sit under "More options", and presets fill in server settings.
 */
export function ConnectModal({ def, existing, preset: startPreset, onClose }: { def: IntegrationCatalogItem; existing?: Integration; preset?: string; onClose: () => void }) {
  const [presetKey, setPresetKey] = useState(() => startPreset ?? initialPreset(def, existing));
  const [values, setValues] = useState<Record<string, Value>>(() => Object.fromEntries(
    def.fields.filter((f) => !f.secret).map((f) => {
      const v = existing ? existing.config?.[f.key] : suggested(def.presets.find((p) => p.key === presetKey))[f.key];
      return [f.key, f.type === 'toggle' && v !== undefined && v !== null && v !== '' ? v === true || v === 'true' : v === undefined || v === null ? '' : f.type === 'date' ? String(v).slice(0, 10) : String(v)];
    }),
  ));
  const [showMore, setShowMore] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const preset = def.presets.find((p) => p.key === presetKey);
  const asked = new Set(preset?.ask ?? []);
  const setByPreset = (f: IntegrationField) => !!preset && f.key in preset.values && !asked.has(f.key);
  const main = def.fields.filter((f) => !setByPreset(f) && (!f.advanced || asked.has(f.key)));
  const more = def.fields.filter((f) => !setByPreset(f) && f.advanced && !asked.has(f.key));
  const missing = main.filter((f) => f.required && !(f.secret && existing?.maskedCredentials?.[f.key]) && !String(values[f.key] ?? '').trim());
  const set = (key: string) => (v: Value) => setValues((s) => ({ ...s, [key]: v }));

  /** Switches the option: its suggestions replace the previous option's, but never something the person typed. */
  const choose = (key: string, found: MailSettings['config'] = {}) => {
    const before = suggested(preset);
    const after = suggested(def.presets.find((p) => p.key === key));
    setPresetKey(key);
    setValues((s) => {
      const next = { ...s };
      for (const [k, v] of Object.entries(before)) if (String(next[k] ?? '') === String(v)) next[k] = '';
      for (const [k, v] of Object.entries(after)) if (!String(next[k] ?? '').trim()) next[k] = String(v);
      for (const [k, v] of Object.entries(found)) next[k] = typeof v === 'boolean' ? v : String(v);
      return next;
    });
  };

  // New mail connection: the address alone is enough to find the server settings.
  const mailForm = existing ? undefined : MAIL_FORMS[def.provider];
  const address = mailForm ? String(values[mailForm.address] ?? '').trim().toLowerCase() : '';
  const [lookedUp, setLookedUp] = useState('');
  const latestAddress = useRef(address);
  useEffect(() => { latestAddress.current = address; }, [address]);
  const detect = useMutation({
    mutationFn: (email: string) => api.post<MailDetectResult>('/integrations/email/detect', { email }),
    onSuccess: (r, email) => {
      const s = mailForm && r[mailForm.part];
      if (s && email === latestAddress.current) choose(s.preset, s.config);
    },
  });
  const lookUp = () => {
    if (!mailForm || address === lookedUp || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(address)) return;
    setLookedUp(address);
    detect.mutate(address);
  };
  const lookup = detect.data && lookedUp === address ? detect.data : undefined;
  const unsupported = !!lookup?.found && !!mailForm && !lookup[mailForm.part];

  const save = useMutationToast(() => {
    const credentials: Record<string, unknown> = {};
    const config: Record<string, unknown> = {};
    for (const f of def.fields) {
      const raw = setByPreset(f) ? preset!.values[f.key] : values[f.key];
      if (raw === undefined || raw === '') {
        // Emptied a saved setting: null tells the server to remove it.
        if (!f.secret && String(existing?.config?.[f.key] ?? '') !== '') config[f.key] = null;
        continue;
      }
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
    <div key={f.key} className={cn(f.type === 'toggle' && 'sm:col-span-2')} onBlur={f.key === mailForm?.address ? lookUp : undefined}>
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
        {mailForm && (
          <div className="space-y-2" onKeyDown={(e) => { if (e.key === 'Enter') lookUp(); }}>
            {renderFields(main.filter((f) => f.key === mailForm.address))}
            <div aria-live="polite">
              {detect.isPending && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" />Looking for your mail server…</p>}
              {lookup && !detect.isPending && (
                <p className={cn('flex gap-2 text-sm', lookup.found && !lookup.warning && !unsupported ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-400')}>
                  {lookup.found && !lookup.warning && !unsupported ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
                  {unsupported ? (lookup.label ? `Receiving from ${lookup.label} is not possible here yet.` : 'No server for receiving was found. Choose your provider below.') : lookup.message}
                </p>
              )}
            </div>
          </div>
        )}
        <PresetPicker presets={def.presets} value={presetKey} onChange={(k) => choose(k)} />
        <div className="grid gap-4 sm:grid-cols-2">{renderFields(main.filter((f) => f.key !== mailForm?.address))}</div>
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
