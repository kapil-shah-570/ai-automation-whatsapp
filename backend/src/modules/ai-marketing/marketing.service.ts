import { Types } from 'mongoose';
import { MarketingContentModel, type ContentType } from './marketing-content.model';
import { chatJson } from '../ai/ai.client';
import { AiInteractionModel } from '../ai/ai-interaction.model';
import { OrganizationModel } from '../organizations/organization.model';
import { approvalRequired, cancelApprovalsFor, registerApprovalHandler, requestApproval } from '../approvals/approvals.service';
import { BadRequest, Conflict, NotFound } from '../../common/errors';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';

const TYPE_GUIDE: Record<ContentType, string> = {
  social_post: 'A social media post for the given platform. Fields: title (internal), body (post text, platform-appropriate length), hashtags (3-8), cta.',
  whatsapp_message: 'A WhatsApp marketing message (max 900 chars, friendly, one clear CTA, may use {{customer.fullName|there}} placeholder). Fields: title, body, cta.',
  email_campaign: 'A marketing email. Fields: title, subject (max 70 chars), body (simple semantic HTML using <p>, <h2>, <ul>, <a>; may use {{customer.fullName|there}}), cta, variants (2 alternative subject lines).',
  ad_copy: 'Ad copy. Fields: title, body (primary text), variants (3 headline options, max 40 chars each), cta.',
  blog_outline: 'A blog article outline. Fields: title (article title), body (2-3 sentence intro), outline (6-10 section headings with one-line notes), hashtags (SEO keywords).',
  offer: 'A promotional offer description. Fields: title, body (offer text incl. conditions placeholder if unknown), cta, notes (terms the business must confirm).',
  subject_lines: 'Email subject lines. Fields: title, variants (8 subject lines, max 60 chars, varied angles).',
  cta_variants: 'Call-to-action variants. Fields: title, variants (8 short CTA texts).',
  hashtags: 'Hashtag set. Fields: title, hashtags (15 relevant hashtags without spaces), notes (how to use them).',
};

/** Phrases that commonly create legal/compliance risk in marketing copy. Advisory warnings, shown to reviewers. */
const RISKY = [/\bguarantee(d)?\b/i, /\b100%\b/, /\brisk[- ]free\b/i, /\bcure(s|d)?\b/i, /\bno side effects\b/i, /\bfree money\b/i, /\bact now or\b/i, /\bbest in the world\b/i, /\bclinically proven\b/i];
export const complianceWarnings = (texts: (string | undefined)[]) => {
  const joined = texts.filter(Boolean).join('\n');
  const w = RISKY.filter((r) => r.test(joined)).map((r) => `Contains a claim that may need substantiation: "${joined.match(r)![0]}"`);
  if (/%|off|discount|sale/i.test(joined) && !/terms|conditions|valid|until|while/i.test(joined)) w.push('Mentions a discount without validity terms or conditions');
  return w;
};

export interface Brief { goal?: string; audience?: string; product?: string; tone?: string; platform?: string; language?: string; offer?: string; keywords?: string; extra?: string }
type Generated = { title?: string; body?: string; subject?: string; cta?: string; hashtags?: string[]; variants?: string[]; outline?: string[]; notes?: string };

const generate = async (orgId: string, type: ContentType, brief: Brief, previous?: Generated, instructions?: string) => {
  const org = await OrganizationModel.findById(orgId).select('name settings').lean();
  const b = ((org?.settings ?? {}) as { brand?: Record<string, string> }).brand ?? {};
  const system = `You are a senior marketing copywriter for ${org?.name ?? 'a business'}.
BRAND CONTEXT:
- Description: ${b.description || 'n/a'}
- Voice: ${b.voice || 'clear, warm, professional'}
- Target audience: ${b.targetAudience || 'n/a'}
- Objectives: ${b.objectives || 'n/a'}
- Website: ${b.website || 'n/a'}
- Competitors (never name or disparage them): ${b.competitors || 'n/a'}
RULES: Write original copy. Do not invent facts, prices, statistics, testimonials or guarantees that are not in the brief; use [placeholders] for unknown specifics. No misleading urgency. Respect the requested language and tone.
TASK: ${TYPE_GUIDE[type]}
Return ONLY a JSON object with the fields listed (omit fields that do not apply).`;
  const user = [
    `Brief: ${JSON.stringify(brief)}`,
    previous ? `Previous version: ${JSON.stringify(previous)}` : '',
    instructions ? `Revision instructions: ${instructions}` : '',
  ].filter(Boolean).join('\n\n');
  const r = await chatJson<Generated>(orgId, [{ role: 'system', content: system }, { role: 'user', content: user.slice(0, 8000) }], { temperature: 0.7, maxTokens: 1200 });
  const d = r.data;
  const clean = {
    title: String(d.title ?? '').slice(0, 200), body: d.body ? String(d.body).slice(0, 20000) : undefined, subject: d.subject ? String(d.subject).slice(0, 200) : undefined,
    cta: d.cta ? String(d.cta).slice(0, 200) : undefined, hashtags: Array.isArray(d.hashtags) ? d.hashtags.map((h) => `#${String(h).replace(/^#/, '').replace(/\s+/g, '')}`).slice(0, 30) : undefined,
    variants: Array.isArray(d.variants) ? d.variants.map(String).slice(0, 12) : undefined, outline: Array.isArray(d.outline) ? d.outline.map(String).slice(0, 20) : undefined, notes: d.notes ? String(d.notes).slice(0, 2000) : undefined,
  };
  if (!clean.body && !clean.variants?.length && !clean.hashtags?.length && !clean.outline?.length) throw BadRequest('The AI returned no usable content; try a more specific brief');
  await new AiInteractionModel({ organizationId: orgId, kind: 'marketing', input: user.slice(0, 8000), output: JSON.stringify(clean).slice(0, 16000), model: r.model, usage: { ...r.usage, embeddingTokens: 0 }, action: 'drafted' }).save();
  return { ...clean, model: r.model, warnings: complianceWarnings([clean.body, clean.subject, clean.cta, ...(clean.variants ?? [])]) };
};

export const listContent = async (orgId: string, q: { page: number; limit: number; type?: string; status?: string; search?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.type) filter.type = q.type;
  if (q.status) filter.status = q.status;
  if (q.search) filter.title = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([
    MarketingContentModel.find(filter).sort({ updatedAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('createdBy', 'fullName').lean(),
    MarketingContentModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

export const getContent = async (orgId: string, id: string) => {
  const c = await MarketingContentModel.findOne({ _id: id, organizationId: orgId }).populate('createdBy approvedBy versions.createdBy', 'fullName').lean();
  if (!c) throw NotFound('Content');
  return c;
};

export const createGenerated = async (orgId: string, userId: string, type: ContentType, brief: Brief, title?: string) => {
  const g = await generate(orgId, type, brief);
  const doc = await new MarketingContentModel({
    organizationId: orgId, type, brief, createdBy: userId, title: title || g.title || `${type.replace('_', ' ')} draft`,
    versions: [{ n: 1, source: 'ai', ...g, createdBy: userId }], currentVersion: 1,
  }).save();
  return doc.toObject();
};

const loadEditable = async (orgId: string, id: string) => {
  const c = await MarketingContentModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Content');
  if (['pending_approval', 'used', 'archived'].includes(c.status)) throw Conflict(`Content is ${c.status.replace('_', ' ')} and cannot be changed`);
  return c;
};

const current = (c: InstanceType<typeof MarketingContentModel>) => c.versions.find((v) => v.n === c.currentVersion)!;

export const regenerate = async (orgId: string, id: string, userId: string, instructions?: string) => {
  const c = await loadEditable(orgId, id);
  const prev = current(c);
  const g = await generate(orgId, c.type as ContentType, c.brief as Brief, { title: prev.title ?? undefined, body: prev.body ?? undefined, subject: prev.subject ?? undefined, variants: prev.variants, hashtags: prev.hashtags, outline: prev.outline }, instructions);
  const n = Math.max(...c.versions.map((v) => v.n)) + 1;
  c.versions.push({ n, source: 'ai', ...g, instructions, createdBy: new Types.ObjectId(userId) } as never);
  c.set({ currentVersion: n, status: 'draft' });
  await c.save();
  return c.toObject();
};

export const saveEdit = async (orgId: string, id: string, userId: string, edit: { title?: string; body?: string; subject?: string; cta?: string; hashtags?: string[]; variants?: string[]; outline?: string[] }) => {
  const c = await loadEditable(orgId, id);
  const prev = current(c);
  const n = Math.max(...c.versions.map((v) => v.n)) + 1;
  const merged = { title: edit.title ?? prev.title, body: edit.body ?? prev.body, subject: edit.subject ?? prev.subject, cta: edit.cta ?? prev.cta, hashtags: edit.hashtags ?? prev.hashtags, variants: edit.variants ?? prev.variants, outline: edit.outline ?? prev.outline, notes: prev.notes };
  c.versions.push({ n, source: 'human', ...merged, warnings: complianceWarnings([merged.body ?? undefined, merged.subject ?? undefined, merged.cta ?? undefined, ...(merged.variants ?? [])]), createdBy: new Types.ObjectId(userId) } as never);
  c.set({ currentVersion: n, status: 'draft' });
  await c.save();
  return c.toObject();
};

export const restoreVersion = async (orgId: string, id: string, n: number) => {
  const c = await loadEditable(orgId, id);
  if (!c.versions.some((v) => v.n === n)) throw NotFound('Version');
  c.set({ currentVersion: n, status: 'draft' });
  await c.save();
  return c.toObject();
};

/** Submit for approval per org policy (public AI content; promotional offers). Auto-approves when policy allows. */
export const submitContent = async (orgId: string, id: string, userId: string) => {
  const c = await loadEditable(orgId, id);
  if (c.status === 'approved') return { content: c.toObject(), approvalRequired: false };
  const v = current(c);
  const needs = (await approvalRequired(orgId, 'aiPublicContent')) || (c.type === 'offer' && (await approvalRequired(orgId, 'promotionalOffers')));
  if (!needs) {
    c.set({ status: 'approved', approvedBy: userId, approvedVersion: c.currentVersion });
    await c.save();
    return { content: c.toObject(), approvalRequired: false };
  }
  const a = await requestApproval({
    organizationId: orgId, type: 'marketing_content', resourceId: id, requestedBy: userId, title: `${c.type.replace(/_/g, ' ')}: ${c.title}`,
    summary: v.warnings?.length ? `${v.warnings.length} compliance warning(s)` : `Version ${v.n} (${v.source === 'ai' ? 'AI generated' : 'edited'})`,
    snapshot: { type: c.type, version: v.n, title: v.title, subject: v.subject, body: v.body, cta: v.cta, hashtags: v.hashtags, variants: v.variants, outline: v.outline, warnings: v.warnings },
  });
  c.set({ status: 'pending_approval', approvalId: a._id });
  await c.save();
  return { content: c.toObject(), approvalRequired: true };
};

registerApprovalHandler('marketing_content', async ({ organizationId, resourceId, status, decidedBy }) => {
  const c = await MarketingContentModel.findOne({ _id: resourceId, organizationId });
  if (!c || c.status !== 'pending_approval') return;
  if (status === 'approved') c.set({ status: 'approved', approvedBy: decidedBy, approvedVersion: c.currentVersion });
  else c.set({ status });
  await c.save();
});

export const archiveContent = async (orgId: string, id: string) => {
  const c = await MarketingContentModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Content');
  await cancelApprovalsFor('marketing_content', id);
  c.status = 'archived';
  await c.save();
};

/** Approved content only: returns the approved version for use in campaigns or social posts. */
export const approvedVersion = async (orgId: string, id: string) => {
  const c = await MarketingContentModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Content');
  if (!['approved', 'used'].includes(c.status)) throw Conflict('Content must be approved before it can be used');
  const v = c.versions.find((x) => x.n === (c.approvedVersion ?? c.currentVersion))!;
  return { content: c, version: v };
};

export const markUsed = async (id: string, kind: 'campaign' | 'social_post', refId: string) =>
  MarketingContentModel.updateOne({ _id: id }, { status: 'used', $push: { usedIn: { kind, id: refId, at: new Date() } } });
