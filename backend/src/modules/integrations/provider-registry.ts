import { z, type ZodType } from 'zod';
import type { Provider } from './integration.model';

export interface TestResult { ok: boolean; message: string; details?: Record<string, unknown> }

/** One input in the connect form. Only the fields a person must fill are shown; `advanced` ones sit under "More options". */
export interface ProviderField {
  key: string; label: string; secret?: boolean; required?: boolean; hint?: string; placeholder?: string;
  type?: 'text' | 'email' | 'url' | 'number' | 'select' | 'toggle' | 'date';
  options?: { value: string; label: string }[];
  advanced?: boolean;
}
/** Ready-made settings (e.g. "Gmail") that fill and hide technical fields. */
export interface ProviderPreset {
  key: string; label: string; values: Record<string, string | number | boolean>; note?: string;
  /** Advanced fields this preset needs the person to fill (e.g. SMTP host for "Other"). One that also has a value starts with it. */
  ask?: string[];
  /** Heading this option is listed under. */
  group?: 'mailbox' | 'service';
}

export interface ProviderDefinition {
  provider: Provider;
  label: string;
  category: 'ai' | 'messaging' | 'email' | 'inbox' | 'social' | 'automation' | 'leads';
  description: string;
  /** Short tag shown on the card, e.g. "Easiest" or "Best for bulk". */
  badge?: string;
  /** Secret fields (encrypted at rest). */
  credentialsSchema: ZodType;
  /** Non-secret configuration. */
  configSchema: ZodType;
  /** Field metadata for the UI form. */
  fields: ProviderField[];
  /** Plain-language, numbered steps to obtain what the form asks for. */
  steps?: { text: string; url?: string }[];
  presets?: ProviderPreset[];
  /** What the operator must obtain to activate this integration. */
  requirements: string[];
  docsUrl?: string;
  multiAccount?: boolean;
  oauth?: boolean;
  /** For multi-account providers: the field whose value names the account (e.g. the sender address), so users never type an "account key". */
  accountKeyFrom?: string;
  lookupKey?: (config: Record<string, unknown>) => string | undefined;
  /** Runs after a connection is saved and its test passed (e.g. registering a webhook). Must not throw. */
  afterConnect?: (organizationId: string) => Promise<void>;
  test: (credentials: Record<string, any>, config: Record<string, any>) => Promise<TestResult>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** Account key derived from a field value: URLs become their host, a leading @ is dropped, everything lower-case and trimmed. */
export const deriveAccountKey = (value: unknown) => {
  const v = String(value ?? '').trim().toLowerCase().replace(/^@/, ''); // "@handle" and "handle" name the same account
  if (!v) return undefined;
  try { if (/^https?:\/\//.test(v)) return new URL(v).host.slice(0, 100); } catch { /* not a URL */ }
  return v.slice(0, 100);
};

const registry = new Map<Provider, ProviderDefinition>();
export const registerProvider = (d: ProviderDefinition) => registry.set(d.provider, d);
export const getProviderDef = (p: Provider) => registry.get(p);
export const allProviderDefs = () => [...registry.values()];
export const emptyObject = z.object({}).passthrough();
