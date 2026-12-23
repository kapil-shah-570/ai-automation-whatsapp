import { OrganizationModel } from '../organizations/organization.model';
import { emailPreheader, toEmailHtml, toPlainText, toWhatsAppMessage, type EmailLook } from '../../common/utils/rich-text';

/**
 * One place that turns what a person writes in the editor (light formatting: **bold**, links, headings, lists,
 * images, [button: …](…) buttons, dividers) into what is really sent: a designed HTML email with a plain-text part,
 * or the best WhatsApp message. The live preview, test sends, campaigns and templates all use it, so what you
 * see is what customers get.
 */

/** "letter": a clean professional letter. "branded": logo, coloured banner, card and footer in the brand colour. */
export type EmailDesign = 'letter' | 'branded';

export interface EmailSource {
  source: string;
  design?: EmailDesign;
  banner?: { title?: string; subtitle?: string; imageUrl?: string };
  /** Inbox preview line shown after the subject. */
  preheader?: string;
}

const brandOf = async (orgId: string) => {
  const org = await OrganizationModel.findById(orgId).select('name settings.brand settings.ai.signature').lean();
  const s = (org?.settings ?? {}) as { brand?: { website?: string; logoUrl?: string; color?: string }; ai?: { signature?: string } };
  return { name: org?.name ?? '', website: s.brand?.website?.trim() ?? '', logoUrl: s.brand?.logoUrl?.trim() ?? '', color: s.brand?.color?.trim() ?? '', signature: s.ai?.signature?.trim() ?? '' };
};

/** What the editor needs to know about the business: its sign-off, name, colour and whether a logo is set. */
export const composeInfo = async (orgId: string) => {
  const b = await brandOf(orgId);
  return {
    brandName: b.name, website: b.website, color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#1a5fd0', hasLogo: !!b.logoUrl,
    signature: b.signature || `Best regards,\n${b.name ? `${b.name} team` : 'The team'}`,
  };
};

/** The brand look for designed emails. Promotions get an "Unsubscribe" link in the footer. */
export const brandLook = async (orgId: string, opts: { marketing?: boolean } = {}): Promise<EmailLook> => {
  const b = await brandOf(orgId);
  return {
    color: b.color, brandName: b.name, logoUrl: b.logoUrl, website: b.website,
    ...(opts.marketing ? { footer: 'You receive this email because you are a customer of ours.', unsubscribe: true } : {}),
  };
};

/** HTML and plain text of an email written in the editor. */
export const composeEmail = async (orgId: string, e: EmailSource, opts: { marketing?: boolean } = {}) => {
  const banner = e.banner?.title?.trim() ? { title: e.banner.title.trim(), subtitle: e.banner.subtitle?.trim() || undefined, imageUrl: e.banner.imageUrl?.trim() || undefined } : undefined;
  const pre = e.preheader?.trim() ? emailPreheader(e.preheader.trim()) : '';
  const html = e.design === 'branded'
    ? toEmailHtml(e.source, { ...(await brandLook(orgId, opts)), banner })
    : toEmailHtml(e.source);
  return { html: pre + html, text: toPlainText(e.source) };
};

/** The WhatsApp message a written text becomes, plus notes about anything WhatsApp cannot show. */
export const composeWhatsApp = (text: string) => toWhatsAppMessage(text);
