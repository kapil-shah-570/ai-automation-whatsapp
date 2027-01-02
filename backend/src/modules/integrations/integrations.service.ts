import { IntegrationLogModel, IntegrationModel, type Provider } from './integration.model';
import { getProviderDef, allProviderDefs, deriveAccountKey } from './provider-registry';
import { encryptJson, maskSecret, tryDecryptJson } from '../../common/utils/crypto';
import { assertSameKey, DIFFERENT_KEY, hasDifferentKey } from './key-guard';
import { BadRequest, IntegrationNotConfigured, NotFound } from '../../common/errors';
import { logger } from '../../common/logger';
import { bus } from '../../events/bus';
import { pageMeta, toSkip } from '../../common/utils/pagination';
import { notify } from '../notifications/notifications.service';

export interface ResolvedIntegration<C = Record<string, any>, K = Record<string, any>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  id: string;
  organizationId: string;
  provider: Provider;
  accountKey: string;
  credentials: C;
  config: K;
  status: string;
}

export const logIntegration = async (organizationId: string, provider: string, action: string, success: boolean, message?: string, metadata?: Record<string, unknown>) => {
  try { await IntegrationLogModel.create({ organizationId, provider, action, success, message: message?.slice(0, 1000), metadata }); } catch (err) { logger.error({ err }, 'integration log failed'); }
};

const unreadable = (label: string) => (hasDifferentKey() ? `${label} cannot be used here. ${DIFFERENT_KEY}` : `The saved password or key for ${label} cannot be read, because it was saved from another server or computer with a different ENCRYPTION_KEY. Open Connections, click Edit and enter it again.`);

/** Loads and decrypts credentials. Throws INTEGRATION_NOT_CONFIGURED when missing/disconnected. */
export const getIntegration = async <C = Record<string, any>, K = Record<string, any>>(orgId: string, provider: Provider, accountKey = 'default', opts: { allowError?: boolean } = {}): Promise<ResolvedIntegration<C, K>> => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const doc = await IntegrationModel.findOne({ organizationId: orgId, provider, accountKey }).select('+credentials').lean();
  if (!doc || !doc.credentials || doc.status === 'disconnected' || (!opts.allowError && doc.status === 'expired')) {
    const label = getProviderDef(provider)?.label ?? provider;
    const stopped = doc?.credentials && doc.status === 'expired'
      ? `${label} stopped working (${doc.lastError || 'access key expired'}). Open Connections and reconnect it${provider === 'whatsapp' ? ' with a permanent access token' : ''}.`
      : undefined;
    throw IntegrationNotConfigured(label, { provider, requirements: getProviderDef(provider)?.requirements }, stopped);
  }
  const credentials = tryDecryptJson<C>(doc.credentials);
  if (!credentials) throw IntegrationNotConfigured(getProviderDef(provider)?.label ?? provider, { provider, reason: 'unreadable_credentials' }, unreadable(getProviderDef(provider)?.label ?? provider));
  return {
    id: String(doc._id), organizationId: orgId, provider, accountKey: doc.accountKey, status: doc.status,
    credentials, config: (doc.config ?? {}) as K,
  };
};

export const findIntegrationByLookup = async (provider: Provider, lookupKey: string) =>
  IntegrationModel.findOne({ provider, lookupKey, status: { $ne: 'disconnected' } }).select('+credentials').lean();

const toPublic = (doc: Record<string, any>, creds?: Record<string, unknown>) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const def = getProviderDef(doc.provider);
  const masked = creds ? Object.fromEntries(Object.entries(creds).map(([k, v]) => [k, typeof v === 'string' ? maskSecret(v) : '••••'])) : {};
  return {
    id: String(doc._id), provider: doc.provider, accountKey: doc.accountKey, label: doc.label ?? def?.label, status: doc.status,
    // The WhatsApp verify token is shown masked; Settings → WhatsApp reveals it to admins on request.
    config: doc.config?.verifyToken ? { ...doc.config, verifyToken: maskSecret(doc.config.verifyToken) } : doc.config, maskedCredentials: masked, scopes: doc.scopes, tokenExpiresAt: doc.tokenExpiresAt,
    lastTestedAt: doc.lastTestedAt, lastError: doc.lastError, updatedAt: doc.updatedAt,
  };
};

export const listIntegrations = async (orgId: string) => {
  const docs = await IntegrationModel.find({ organizationId: orgId }).select('+credentials').lean();
  return docs.map((d) => {
    const creds = tryDecryptJson(d.credentials);
    return toPublic(d.credentials && !creds ? { ...d, status: 'error', lastError: unreadable(d.label ?? getProviderDef(d.provider as Provider)?.label ?? d.provider) } : d, creds);
  });
};

export const catalog = () =>
  allProviderDefs().map((d) => ({
    provider: d.provider, label: d.label, category: d.category, description: d.description, badge: d.badge, fields: d.fields,
    steps: d.steps ?? [], presets: d.presets ?? [], requirements: d.requirements, docsUrl: d.docsUrl, multiAccount: !!d.multiAccount, oauth: !!d.oauth, accountKeyFrom: d.accountKeyFrom,
  }));

/** Connect or update. Secret fields left blank keep their stored value. Runs a live connection test. */
/** Token expiry reported by the provider test (details.tokenExpiresAt) or entered by the operator (config.tokenExpiresAt). */
const tokenExpiry = (result: { details?: Record<string, unknown> }, config: Record<string, unknown>) => {
  const raw = result.details?.tokenExpiresAt ?? config.tokenExpiresAt;
  const d = raw ? new Date(raw as string) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export const upsertIntegration = async (orgId: string, actorId: string, provider: Provider, input: { accountKey?: string; label?: string; credentials?: Record<string, unknown>; config?: Record<string, unknown> }) => {
  const def = getProviderDef(provider);
  if (!def) throw BadRequest(`Unknown provider ${provider}`);
  await assertSameKey();
  const derived = def.multiAccount && def.accountKeyFrom ? deriveAccountKey(input.config?.[def.accountKeyFrom] ?? input.credentials?.[def.accountKeyFrom]) : undefined;
  const accountKey = input.accountKey ?? derived ?? 'default';
  const existing = await IntegrationModel.findOne({ organizationId: orgId, provider, accountKey }).select('+credentials');
  // Unreadable old values must not stop the person from entering new ones.
  const prevCreds = tryDecryptJson(existing?.credentials) ?? {};
  const mergedCreds = { ...prevCreds, ...Object.fromEntries(Object.entries(input.credentials ?? {}).filter(([, v]) => v !== '' && v !== undefined && v !== null)) };
  const credsR = def.credentialsSchema.safeParse(mergedCreds);
  // null = the person emptied this field: drop the stored value.
  const mergedConfig = Object.fromEntries(Object.entries({ ...(existing?.config ?? {}), ...(input.config ?? {}) }).filter(([, v]) => v !== null));
  const configR = def.configSchema.safeParse(mergedConfig);
  if (!credsR.success || !configR.success) {
    // Plain-language errors that name the form field ("Password is required"), not the internal key.
    const issues = [...(credsR.error?.issues ?? []), ...(configR.error?.issues ?? [])];
    const details = issues.map((i) => {
      const key = String(i.path[0] ?? '');
      const label = def.fields.find((f) => f.key === key)?.label ?? key;
      const missing = i.code === 'invalid_type' && /undefined/.test(i.message);
      return { path: key, message: missing ? `${label} is required` : `${label}: ${i.message}` };
    });
    throw BadRequest(details.map((d) => d.message).join(' · '), details);
  }
  const creds = credsR.data as Record<string, unknown>;
  const config = configR.data as Record<string, unknown>;
  const result = await def.test(creds, config).catch((e: Error) => ({ ok: false, message: e.message } as const));
  // Incoming webhooks are routed by this key, so it is only set once the provider accepted the credentials: otherwise
  // anyone could type another business's phone number ID and receive its messages. A key proven earlier is kept
  // when a later test fails (an expired token must not lose incoming messages).
  const key = def.lookupKey?.(config);
  const lookupKey = key && (result.ok || existing?.lookupKey === key) ? key : undefined;
  const doc = await IntegrationModel.findOneAndUpdate(
    { organizationId: orgId, provider, accountKey },
    {
      organizationId: orgId, provider, accountKey, label: input.label ?? existing?.label, credentials: encryptJson(creds), config: { ...config, ...(result.ok && 'details' in result && result.details ? { verified: result.details } : {}) },
      ...(lookupKey ? { lookupKey } : { $unset: { lookupKey: 1 } }), tokenExpiresAt: tokenExpiry(result as { details?: Record<string, unknown> }, config), status: result.ok ? 'connected' : 'error', lastTestedAt: new Date(), lastError: result.ok ? null : result.message, connectedBy: actorId,
    },
    { upsert: true, returnDocument: 'after', runValidators: true },
  ).select('+credentials').lean();
  await logIntegration(orgId, provider, 'connect', result.ok, result.message);
  if (result.ok) await def.afterConnect?.(orgId);
  if (result.ok && def.category === 'ai') bus.emit('ai.changed', { organizationId: orgId });
  return { integration: toPublic(doc!, creds), test: result };
};

export const testIntegration = async (orgId: string, provider: Provider, accountKey = 'default') => {
  const def = getProviderDef(provider);
  if (!def) throw BadRequest(`Unknown provider ${provider}`);
  const integ = await getIntegration(orgId, provider, accountKey, { allowError: true });
  const before = JSON.stringify(integ.credentials);
  const result = await def.test(integ.credentials, integ.config).catch((e: Error) => ({ ok: false, message: e.message }));
  // Providers with rotating refresh tokens (TikTok) update the credentials object during the test: keep the new token.
  if (JSON.stringify(integ.credentials) !== before) await updateIntegrationCredentials(orgId, provider, accountKey, integ.credentials as Record<string, unknown>);
  await IntegrationModel.updateOne({ _id: integ.id }, { status: result.ok ? 'connected' : 'error', lastTestedAt: new Date(), lastError: result.ok ? null : result.message, ...(result.ok && def.lookupKey ? { lookupKey: def.lookupKey(integ.config as Record<string, unknown>) } : {}) });
  await logIntegration(orgId, provider, 'test', result.ok, result.message);
  if (!result.ok) {
    await notify({ organizationId: orgId, category: 'integrations', severity: 'error', title: `${def.label} connection test failed`, body: result.message, link: '/integrations', permission: 'integrations:manage', dedupeKey: `integ-fail-${integ.id}-${new Date().toISOString().slice(0, 13)}` });
  }
  return result;
};

/** Merges new secret values (e.g. a rotated refresh token) into an integration's encrypted credentials. */
export const updateIntegrationCredentials = async (orgId: string, provider: Provider, accountKey: string, patch: Record<string, unknown>) => {
  const doc = await IntegrationModel.findOne({ organizationId: orgId, provider, accountKey }).select('+credentials');
  if (!doc?.credentials) return false;
  // Never replace what another server saved with its own key.
  if (hasDifferentKey()) return false;
  const merged = { ...tryDecryptJson(doc.credentials), ...patch };
  await IntegrationModel.updateOne({ _id: doc._id }, { credentials: encryptJson(merged) });
  return true;
};

export const disconnectIntegration = async (orgId: string, provider: Provider, accountKey = 'default') => {
  const r = await IntegrationModel.updateOne({ organizationId: orgId, provider, accountKey }, { status: 'disconnected', $unset: { credentials: 1 } });
  if (!r.matchedCount) throw NotFound('Integration');
  await logIntegration(orgId, provider, 'disconnect', true);
};

/** Marks an integration unhealthy after a provider auth failure at runtime. */
export const markIntegrationError = async (orgId: string, provider: Provider, message: string, accountKey = 'default', expired = false) => {
  await IntegrationModel.updateOne({ organizationId: orgId, provider, accountKey }, { status: expired ? 'expired' : 'error', lastError: message.slice(0, 500) });
  await notify({ organizationId: orgId, category: 'integrations', severity: 'error', title: `${getProviderDef(provider)?.label ?? provider} needs attention`, body: message, link: '/integrations', permission: 'integrations:manage', dedupeKey: `integ-err-${provider}-${accountKey}-${new Date().toISOString().slice(0, 10)}` });
};

export const listIntegrationLogs = async (orgId: string, q: { page: number; limit: number; provider?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.provider) filter.provider = q.provider;
  const [items, total] = await Promise.all([IntegrationLogModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).lean(), IntegrationLogModel.countDocuments(filter)]);
  return { items, meta: pageMeta(q, total) };
};

/** Scheduled: warn about tokens expiring within 7 days. */
export const warnExpiringTokens = async () => {
  const soon = await IntegrationModel.find({ status: 'connected', tokenExpiresAt: { $ne: null, $lte: new Date(Date.now() + 7 * 86400_000) } }).lean();
  for (const i of soon) {
    const expired = i.tokenExpiresAt! < new Date();
    if (expired) await IntegrationModel.updateOne({ _id: i._id }, { status: 'expired' });
    await notify({
      organizationId: String(i.organizationId), category: 'integrations', severity: expired ? 'error' : 'warning',
      title: `${getProviderDef(i.provider as Provider)?.label ?? i.provider} token ${expired ? 'expired' : 'expires soon'}`,
      body: `Reconnect before ${i.tokenExpiresAt!.toISOString().slice(0, 10)} to avoid interruptions.`, link: '/integrations',
      permission: 'integrations:manage', dedupeKey: `token-exp-${i._id}-${expired ? 'x' : 'w'}`,
    });
  }
  return { checked: soon.length };
};
