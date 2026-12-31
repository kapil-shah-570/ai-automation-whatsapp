import { OrganizationModel } from '../../organizations/organization.model';
import { logoFromKey } from './footer-logo';
import { addFooter, footerHasContent, type EmailFooter, type FooterBrand, type FooterContext } from './email-footer';

const EMPTY: EmailFooter = { enabled: false, style: 'simple', align: 'left', color: '', textColor: '', showLogo: false, logo: '', onReplies: true, name: '', tagline: '', phone: '', whatsapp: '', email: '', websites: [], address: '', note: '', social: {} };

/** The saved footer (or a first suggestion, switched off, from the business name and website) and the brand it uses. */
export const getFooter = async (orgId: string): Promise<{ footer: EmailFooter; brand: FooterBrand; saved: boolean }> => {
  const org = await OrganizationModel.findById(orgId).select('name settings.brand settings.emailFooter').lean();
  const b = org?.settings?.brand;
  const brand = { color: b?.color?.trim() ?? '', logoUrl: b?.logoUrl?.trim() ?? '' };
  const own = org?.settings?.emailFooter as (Partial<EmailFooter> & { website?: string }) | undefined;
  if (own) {
    // Footers saved before several websites were possible have one in `website`.
    const { website, ...rest } = own;
    return { footer: { ...EMPTY, ...rest, websites: rest.websites?.length ? rest.websites : website ? [website] : [], social: { ...own.social } }, brand, saved: true };
  }
  const site = b?.website?.trim() ?? '';
  return { footer: { ...EMPTY, name: org?.name ?? '', websites: site ? [/^https?:\/\//i.test(site) ? site : `https://${site}`] : [], showLogo: !!brand.logoUrl }, brand, saved: false };
};

export const saveFooter = async (orgId: string, footer: EmailFooter) => {
  await OrganizationModel.updateOne({ _id: orgId }, { $set: { 'settings.emailFooter': footer } }, { runValidators: true });
  return getFooter(orgId);
};

/** Puts the business's footer on one email. Null when it has none, so the email goes out exactly as before. */
export const withFooter = async (orgId: string, mail: { html: string; text: string }, ctx: FooterContext & { reply?: boolean }, draft?: EmailFooter) => {
  const { footer: saved, brand } = await getFooter(orgId);
  const footer = draft ?? saved;
  const own = logoFromKey(orgId, footer.logo);
  const look = own ? { ...brand, logoUrl: own.url, logoSize: own } : brand;
  if (!footer.enabled || (ctx.reply && !footer.onReplies) || !footerHasContent(footer, look)) return null;
  return addFooter(mail, footer, look, ctx);
};
