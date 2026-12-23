'use client';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui';
import { RuleBuilder } from '@/components/shared/rule-builder';
import { titleCase } from '@/lib/utils';
import type { RuleSet } from '@/types/api';
import { getPath, setPath, type FieldSpec } from '@/components/automation/workflow-meta';
import { useStepOptions } from '../_lib/use-step-options';
import { ListInput } from './list-input';
import { KvInput } from './kv-input';

type Cfg = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Renders a config object from a field spec list. Text inputs commit on blur to keep typing smooth. */
export const ConfigFields = ({ specs, value, onChange, disabled }: { specs: FieldSpec[]; value: Cfg; onChange: (v: Cfg) => void; disabled?: boolean }) => {
  const o = useStepOptions();
  const set = (key: string, v: unknown) => onChange(setPath(value, key, v));
  return (
    <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2">
      {specs.filter((s) => !s.showIf || s.showIf(value)).map((s) => {
        const v = getPath(value, s.key);
        const wide = ['textarea', 'kv', 'audience', 'social_targets', 'list', 'multiselect'].includes(s.kind);
        let input: React.ReactNode;
        switch (s.kind) {
          case 'text': input = <Input key={String(v ?? '')} defaultValue={v ?? ''} placeholder={s.placeholder} onBlur={(e) => set(s.key, e.target.value.trim() || undefined)} />; break;
          case 'textarea': input = <Textarea key={String(v ?? '').length} rows={s.key === 'html' ? 6 : 3} defaultValue={v ?? ''} placeholder={s.placeholder} onBlur={(e) => set(s.key, e.target.value || undefined)} />; break;
          case 'number': input = <Input type="number" key={String(v ?? '')} defaultValue={v ?? ''} onBlur={(e) => set(s.key, e.target.value === '' ? undefined : Number(e.target.value))} />; break;
          case 'select': input = (
            <div className="space-y-1">
              <Select value={s.options!.includes(v) ? v : v ? '__custom' : ''} onChange={(e) => set(s.key, e.target.value === '__custom' ? 'customFields.' : e.target.value || undefined)}>
                {!s.required && <option value="">—</option>}
                {s.options!.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}
                {s.key === 'field' && <option value="__custom">Custom field…</option>}
              </Select>
              {s.key === 'field' && typeof v === 'string' && v.startsWith('customFields.') && <Input defaultValue={v} aria-label="Custom field path" onBlur={(e) => set(s.key, e.target.value.trim())} />}
            </div>
          ); break;
          case 'multiselect': input = (
            <div className="flex flex-wrap gap-3">
              {s.options!.map((x) => <Checkbox key={x} label={titleCase(x)} checked={(v ?? []).includes(x)} onChange={(e) => { const cur: string[] = v ?? []; const next = e.target.checked ? [...cur, x] : cur.filter((y) => y !== x); set(s.key, next.length ? next : undefined); }} />)}
            </div>
          ); break;
          case 'list': input = <ListInput key={(v ?? []).join('|')} value={v} placeholder={s.placeholder} onChange={(x) => set(s.key, x)} />; break;
          case 'bool': input = <Checkbox label="Enabled" checked={!!v} onChange={(e) => set(s.key, e.target.checked)} />; break;
          case 'kv': input = <KvInput value={v} onChange={(x) => set(s.key, x)} />; break;
          case 'user': input = (
            <Select value={v ?? ''} onChange={(e) => set(s.key, e.target.value || undefined)}>
              <option value="">Select a user…</option>
              {o.users.data?.data.filter((u) => u.status === 'active').map((u) => <option key={u.id} value={u.id}>{u.fullName} ({titleCase(u.role)})</option>)}
            </Select>
          ); break;
          case 'wa_template': {
            const list = o.templates.data ?? [];
            input = (
              <div className="space-y-1">
                <Select value={v ? `${v}|${value.language}` : ''} onChange={(e) => { const [name, language] = e.target.value.split('|'); onChange({ ...value, templateName: name, language: language ?? 'en' }); }}>
                  <option value="">{o.templates.isError ? 'WhatsApp not connected' : list.length ? 'Select an approved template…' : 'No approved templates (sync on the WhatsApp page)'}</option>
                  {list.map((t) => <option key={t._id} value={`${t.name}|${t.language}`}>{t.name} ({t.language}, {t.bodyVariableCount} vars)</option>)}
                  {v && !list.some((t) => t.name === v) && <option value={`${v}|${value.language}`}>{v} ({value.language}) — not synced</option>}
                </Select>
              </div>
            );
            break;
          }
          case 'social_targets': {
            const accounts = o.social.data ?? [];
            const cur: { provider: string; accountKey: string }[] = v ?? [];
            input = accounts.length ? (
              <div className="flex flex-wrap gap-3">
                {accounts.map((a) => {
                  const on = cur.some((t) => t.provider === a.provider && t.accountKey === a.accountKey);
                  return <Checkbox key={`${a.provider}:${a.accountKey}`} label={`${titleCase(a.provider)} · ${a.label}${a.status !== 'connected' ? ` (${a.status})` : ''}`} checked={on} onChange={(e) => set(s.key, e.target.checked ? [...cur, { provider: a.provider, accountKey: a.accountKey }] : cur.filter((t) => !(t.provider === a.provider && t.accountKey === a.accountKey)))} />;
                })}
              </div>
            ) : <p className="text-sm text-muted">No social accounts connected. Connect Facebook, Instagram or LinkedIn under Connections.</p>;
            break;
          }
          case 'email_account': input = (
            <Select value={v ?? ''} onChange={(e) => set(s.key, e.target.value || undefined)}>
              <option value="">Default sender</option>
              {o.email.data?.map((a) => <option key={a.id} value={a.accountKey}>{titleCase(a.provider)} · {a.fromEmail ?? a.accountKey}</option>)}
            </Select>
          ); break;
          case 'n8n_account': {
            const conns = (o.n8n.data ?? []).filter((i) => i.provider === 'n8n');
            input = conns.length ? (
              <Select value={v ?? 'default'} onChange={(e) => set(s.key, e.target.value === 'default' ? undefined : e.target.value)}>
                {conns.map((c) => <option key={c.accountKey} value={c.accountKey}>{c.accountKey} ({c.status})</option>)}
              </Select>
            ) : <p className="text-sm text-muted">No n8n connection yet. Add one under Connections → n8n.</p>;
            break;
          }
          case 'workflow': input = (
            <Select value={v ?? ''} onChange={(e) => set(s.key, e.target.value || undefined)}>
              <option value="">Select a workflow…</option>
              {o.workflows.data?.data.map((w) => <option key={w._id} value={w._id}>{w.name} ({w.status})</option>)}
            </Select>
          ); break;
          case 'segment': input = (
            <Select value={v ?? ''} onChange={(e) => set(s.key, e.target.value || undefined)}>
              <option value="">No segment</option>
              {o.segments.data?.data.map((sg) => <option key={sg._id} value={sg._id}>{sg.name}</option>)}
            </Select>
          ); break;
          case 'audience': {
            const aud = v as { rules?: RuleSet; segmentId?: string; limit?: number } | undefined;
            input = (
              <div className="space-y-3 rounded-lg border border-default p-3">
                <Checkbox label="Run once per matching customer" checked={!!aud} onChange={(e) => set(s.key, e.target.checked ? { rules: { match: 'all', conditions: [] }, limit: 1000 } : undefined)} />
                {aud && (
                  <>
                    <RuleBuilder value={aud.rules ?? { match: 'all', conditions: [] }} onChange={(r) => set(s.key, { ...aud, rules: r })} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="And in segment">
                        <Select value={aud.segmentId ?? ''} onChange={(e) => set(s.key, { ...aud, segmentId: e.target.value || undefined })}>
                          <option value="">Any</option>
                          {o.segments.data?.data.map((sg) => <option key={sg._id} value={sg._id}>{sg.name}</option>)}
                        </Select>
                      </Field>
                      <Field label="Max customers per run (≤ 5000)"><Input type="number" min={1} max={5000} defaultValue={aud.limit ?? 1000} onBlur={(e) => set(s.key, { ...aud, limit: Number(e.target.value) || 1000 })} /></Field>
                    </div>
                  </>
                )}
              </div>
            );
            break;
          }
        }
        return <Field key={s.key} label={s.label} hint={s.hint} required={s.required} className={wide ? 'sm:col-span-2' : undefined}>{input}</Field>;
      })}
    </fieldset>
  );
};
