import { Types } from 'mongoose';
import { MarketingContentModel, type ContentType } from './marketing-content.model';
import { chatJson } from '../ai/ai.client';
import { AiInteractionModel } from '../ai/ai-interaction.model';
import { OrganizationModel } from '../organizations/organization.model';
import { approvalRequired, cancelApprovalsFor, registerApprovalHandler, requestApproval } from '../approvals/approvals.service';
import { BadRequest, Conflict, NotFound } from '../../common/errors';
import { assertOwnsOrAdmin, type Actor } from '../../common/utils/ownership';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';
import { emailPreheader, linkHosts, restrictLinks, toArticleHtml, toEmailHtml } from '../../common/utils/rich-text';

/** The formatting the AI writes in; the server turns it into HTML (email, blog) or keeps it (WhatsApp). */
const RICH = 'Formatting syntax: "# " H1, "## " H2, "### " H3 headings; **bold**; [descriptive link text](https://link); a call-to-action button on its own line as [button: Label](https://link); an image on its own line as ![description](https://image-link); a line with only "---" as a divider; "- " bullet points; "1. " numbered steps; a blank line between paragraphs.';
const LINKS = 'Links and images: use only the business website and links or image links given in the brief. When you need a link you do not have, use https://example.com/add-your-link and mention it in notes. Never invent other links or image links.';

const TYPE_GUIDE: Record<ContentType, string> = {
  social_post: 'A social media post for the given platform. Fields: title (internal), body (post text, platform-appropriate length), hashtags (3-8), cta.',
  whatsapp_message: `A WhatsApp marketing message, written to become a WhatsApp template. Fields:
- title (internal name)
- header: a short bold headline shown above the message (max 60 characters, no emoji, no formatting)
- body: max 900 characters. WhatsApp formatting: *single asterisks* to bold the 1-3 key facts (offer, price, deadline), _underscores_ for italics, "• " at the start of a line for a list of 3+ benefits, short paragraphs separated by a blank line, at most 2 emoji. May use the {{customer.fullName|there}} placeholder in the greeting. Do not put the call-to-action link in the body (it goes in buttons).
- footer: short small print (max 60 characters), e.g. validity or "Reply STOP to unsubscribe"
- buttons: 1-3 buttons, each {"type": "URL", "text": max 25 characters e.g. "Shop now", "Learn more", "Book now", "url": "https://…"} or {"type": "QUICK_REPLY", "text": max 25 characters e.g. "Contact us", "Not interested"}. At most one URL button, and only with a link you have.
- cta: the main call to action in a few words
${LINKS}`,
  email_campaign: `A marketing email, written professionally, in a clean modern newsletter layout. Fields:
- title (internal name)
- subject: max 60 characters, specific and benefit-led, no ALL CAPS, no spammy words
- preheader: max 90 characters, the preview text shown after the subject in the inbox
- banner_title: the big headline in the coloured banner at the top (max 60 characters)
- banner_subtitle: one supporting line under it (max 110 characters)
- banner_image: a banner image link only if the brief gives one, else omit
- body: the email content in the formatting syntax below. Structure: greeting with {{customer.fullName|there}}; a strong opening line with the main benefit; "## " section headings for 2-3 short sections (benefits, how it works, offer details); **bold** for the key facts (offer, price, deadline, dates); a bullet list for 3+ benefits; a "---" divider between major sections; one main call-to-action button ([button: Get started](link)) after the offer, and optionally one secondary text link; a short friendly close and sign-off. 150-300 words. No tables, no HTML.
- cta: the main call to action label
- variants: 2 alternative subject lines
${RICH}
${LINKS}`,
  blog_post: `An SEO-optimised blog article. Fields:
- title: the SEO title, max 60 characters, with the main keyword near the start
- slug: lowercase-words-with-hyphens for the page address, 3-6 words, main keyword included
- meta_description: 140-160 characters, includes the main keyword and a reason to click
- hashtags: 5-8 SEO keywords and phrases (main keyword first), no # needed
- body: the full article in the formatting syntax below, 700-1200 words: one "# " H1 (the title); an engaging intro paragraph that uses the main keyword in the first 100 words; 4-6 "## " H2 sections with "### " H3 sub-sections where useful, headings that contain related keywords; short paragraphs; **bold** for key terms and takeaways; bullet or numbered lists for steps and tips; internal links to pages on the business website with descriptive anchor text; external links only to sources given in the brief; a "## " conclusion or FAQ section; a closing call-to-action button ([button: Contact us](link) or [button: Learn more](link)).
- outline: the H2/H3 headings in order
- notes: suggested images (what each should show and its alt text) and links to add, for the writer to finish
${RICH}
${LINKS}`,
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
type Generated = {
  title?: string; body?: string; subject?: string; cta?: string; hashtags?: string[]; variants?: string[]; outline?: string[]; notes?: string;
  preheader?: string; banner_title?: string; banner_subtitle?: string; banner_image?: string; header?: string; footer?: string; meta_description?: string; slug?: string;
  buttons?: { type?: string; text?: string; url?: string }[];
};
type Previous = { title?: string; body?: string; subject?: string; variants?: string[]; hashtags?: string[]; outline?: string[] };

/** Placeholder for a link the AI did not have: the reviewer replaces it before sending. */
export const LINK_PLACEHOLDER = 'https://example.com/add-your-link';
const looksHtml = (s: string) => /<\/?(p|h[1-6]|ul|ol|div|table|a)\b/i.test(s);
const str = (x: unknown, n: number) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, n) : undefined);

const generate = async (orgId: string, type: ContentType, brief: Brief, previous?: Previous, instructions?: string) => {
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
  // Only the business website and links from the brief are kept; any other link becomes a visible placeholder.
  const allowed = linkHosts([b.website, b.logoUrl, ...Object.values(brief)]);
  allowed.add('example.com');
  const fixLinks = (t?: string) => (t ? restrictLinks(t, allowed, LINK_PLACEHOLDER).text : t);
  const rawBody = fixLinks(d.body ? String(d.body) : undefined);
  const look = { color: b.color, brandName: org?.name, logoUrl: b.logoUrl, website: b.website };
  let body = rawBody;
  let bodySource: string | undefined;
  if (rawBody && !looksHtml(rawBody) && type === 'email_campaign') {
    bodySource = rawBody;
    const banner = str(d.banner_title, 80) ? { title: str(d.banner_title, 80)!, subtitle: str(d.banner_subtitle, 160), imageUrl: fixLinks(str(d.banner_image, 500)) } : undefined;
    body = (str(d.preheader, 120) ? emailPreheader(str(d.preheader, 120)!) : '') + toEmailHtml(rawBody, { ...look, banner, unsubscribe: true });
  } else if (rawBody && !looksHtml(rawBody) && type === 'blog_post') {
    bodySource = rawBody;
    body = toArticleHtml(rawBody, b.color);
  }
  const buttons = Array.isArray(d.buttons) ? d.buttons.map((x) => ({ type: x?.type === 'URL' ? 'URL' as const : 'QUICK_REPLY' as const, text: String(x?.text ?? '').trim().slice(0, 25), url: x?.type === 'URL' ? fixLinks(str(x?.url, 500)) : undefined }))
    .filter((x) => x.text && (x.type === 'QUICK_REPLY' || (x.url && /^https:\/\//.test(x.url)))).slice(0, 3) : undefined;
  const clean = {
    bodySource, header: str(d.header, 60), footer: str(d.footer, 60), buttons: buttons?.length ? buttons : undefined,
    metaDescription: str(d.meta_description, 300), slug: str(d.slug, 120)?.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, ''),
    title: String(d.title ?? '').slice(0, 200), body: body ? body.slice(0, 20000) : undefined, subject: d.subject ? String(d.subject).slice(0, 200) : undefined,
    cta: d.cta ? String(d.cta).slice(0, 200) : undefined, hashtags: Array.isArray(d.hashtags) ? d.hashtags.map((h) => `#${String(h).replace(/^#/, '').replace(/\s+/g, '')}`).slice(0, 30) : undefined,
    variants: Array.isArray(d.variants) ? d.variants.map(String).slice(0, 12) : undefined, outline: Array.isArray(d.outline) ? d.outline.map(String).slice(0, 20) : undefined, notes: d.notes ? String(d.notes).slice(0, 2000) : undefined,
  };
  if (!clean.body && !clean.variants?.length && !clean.hashtags?.length && !clean.outline?.length) throw BadRequest('The AI returned no usable content; try a more specific brief');
  await new AiInteractionModel({ organizationId: orgId, kind: 'marketing', input: user.slice(0, 8000), output: JSON.stringify(clean).slice(0, 16000), model: r.model, usage: { ...r.usage, embeddingTokens: 0 }, action: 'drafted' }).save();
  const warnings = complianceWarnings([bodySource ?? clean.body, clean.subject, clean.cta, ...(clean.variants ?? [])]);
  if (JSON.stringify(clean).includes(LINK_PLACEHOLDER)) warnings.push(`Contains a placeholder link (${LINK_PLACEHOLDER}): replace it with your real link before sending`);
  return { ...clean, model: r.model, warnings };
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

/** WhatsApp and email message templates: ready to use right away unless the "messageTemplates" approval policy is turned on. */
export const TEMPLATE_TYPES: ContentType[] = ['whatsapp_message', 'email_campaign', 'subject_lines', 'cta_variants'];
const templateReady = async (orgId: string, type: string) => TEMPLATE_TYPES.includes(type as ContentType) && !(await approvalRequired(orgId, 'messageTemplates'));
/** Marks the current version as ready (approved) when no approval is needed for this kind of content. */
const readyIfAllowed = async (orgId: string, c: InstanceType<typeof MarketingContentModel>, userId: string) => {
  if (await templateReady(orgId, c.type)) c.set({ status: 'approved', approvedBy: userId, approvedVersion: c.currentVersion });
};

export const createGenerated = async (orgId: string, userId: string, type: ContentType, brief: Brief, title?: string) => {
  const g = await generate(orgId, type, brief);
  const doc = await new MarketingContentModel({
    organizationId: orgId, type, brief, createdBy: userId, title: title || g.title || `${type.replace('_', ' ')} draft`,
    versions: [{ n: 1, source: 'ai', ...g, createdBy: userId }], currentVersion: 1,
  });
  await readyIfAllowed(orgId, doc, userId);
  await doc.save();
  return doc.toObject();
};

/** Content that may be changed. Templates stay editable after use (campaigns keep their own copy); only the creator or an admin may edit when `actor` is given. */
const loadEditable = async (orgId: string, id: string, actor?: Actor) => {
  const c = await MarketingContentModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Content');
  if (actor) assertOwnsOrAdmin(actor, c.createdBy, 'content');
  const locked = TEMPLATE_TYPES.includes(c.type as ContentType) ? ['pending_approval', 'archived'] : ['pending_approval', 'used', 'archived'];
  if (locked.includes(c.status)) throw Conflict(`Content is ${c.status.replace('_', ' ')} and cannot be changed`);
  return c;
};

const current = (c: InstanceType<typeof MarketingContentModel>) => c.versions.find((v) => v.n === c.currentVersion)!;

export const regenerate = async (orgId: string, id: string, userId: string, instructions?: string) => {
  const c = await loadEditable(orgId, id);
  const prev = current(c);
  const g = await generate(orgId, c.type as ContentType, c.brief as Brief, { title: prev.title ?? undefined, body: prev.bodySource ?? prev.body ?? undefined, subject: prev.subject ?? undefined, variants: prev.variants, hashtags: prev.hashtags, outline: prev.outline }, instructions);
  const n = Math.max(...c.versions.map((v) => v.n)) + 1;
  c.versions.push({ n, source: 'ai', ...g, instructions, createdBy: new Types.ObjectId(userId) } as never);
  c.set({ currentVersion: n, status: 'draft' });
  await readyIfAllowed(orgId, c, userId);
  await c.save();
  return c.toObject();
};

export const saveEdit = async (orgId: string, id: string, userId: string, edit: { title?: string; body?: string; subject?: string; cta?: string; hashtags?: string[]; variants?: string[]; outline?: string[]; header?: string; footer?: string; metaDescription?: string; slug?: string }, actor?: Actor) => {
  const c = await loadEditable(orgId, id, actor);
  const prev = current(c);
  const n = Math.max(...c.versions.map((v) => v.n)) + 1;
  const merged = {
    title: edit.title ?? prev.title, body: edit.body ?? prev.body, subject: edit.subject ?? prev.subject, cta: edit.cta ?? prev.cta, hashtags: edit.hashtags ?? prev.hashtags, variants: edit.variants ?? prev.variants, outline: edit.outline ?? prev.outline, notes: prev.notes,
    // An edited body is the new truth: its old formatted source no longer matches it.
    bodySource: edit.body !== undefined && edit.body !== prev.body ? undefined : prev.bodySource,
    header: edit.header ?? prev.header, footer: edit.footer ?? prev.footer, buttons: prev.buttons, metaDescription: edit.metaDescription ?? prev.metaDescription, slug: edit.slug ?? prev.slug,
  };
  c.versions.push({ n, source: 'human', ...merged, warnings: complianceWarnings([merged.body ?? undefined, merged.subject ?? undefined, merged.cta ?? undefined, ...(merged.variants ?? [])]), createdBy: new Types.ObjectId(userId) } as never);
  c.set({ currentVersion: n, status: 'draft' });
  await readyIfAllowed(orgId, c, userId);
  await c.save();
  return c.toObject();
};

export const restoreVersion = async (orgId: string, id: string, n: number, userId?: string) => {
  const c = await loadEditable(orgId, id);
  if (!c.versions.some((v) => v.n === n)) throw NotFound('Version');
  c.set({ currentVersion: n, status: 'draft' });
  if (userId) await readyIfAllowed(orgId, c, userId);
  await c.save();
  return c.toObject();
};

/** Submit for approval per org policy (public AI content; promotional offers; message templates). Auto-approves when policy allows. */
export const submitContent = async (orgId: string, id: string, userId: string) => {
  const c = await loadEditable(orgId, id);
  if (c.status === 'approved') return { content: c.toObject(), approvalRequired: false };
  const v = current(c);
  const needs = TEMPLATE_TYPES.includes(c.type as ContentType)
    ? await approvalRequired(orgId, 'messageTemplates')
    : (await approvalRequired(orgId, 'aiPublicContent')) || (c.type === 'offer' && (await approvalRequired(orgId, 'promotionalOffers')));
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

export const archiveContent = async (orgId: string, id: string, actor?: Actor) => {
  const c = await MarketingContentModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Content');
  if (actor) assertOwnsOrAdmin(actor, c.createdBy, 'content');
  await cancelApprovalsFor('marketing_content', id);
  c.status = 'archived';
  await c.save();
};

/** Deletes content and its versions. Pending approvals for it are cancelled. */
export const deleteContent = async (orgId: string, id: string, actor: Actor) => {
  const c = await MarketingContentModel.findOne({ _id: id, organizationId: orgId }).select('createdBy').lean();
  if (!c) throw NotFound('Content');
  assertOwnsOrAdmin(actor, c.createdBy, 'content');
  await cancelApprovalsFor('marketing_content', id);
  await MarketingContentModel.deleteOne({ _id: id, organizationId: orgId });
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
