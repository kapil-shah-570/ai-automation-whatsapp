/** What a synced Meta template needs at send time, beyond its {{n}} body variables. */
export interface TemplateRequirements {
  /** Header shows an image/video/document: a public link must be supplied. */
  headerMedia?: 'image' | 'video' | 'document';
  /** Why this template cannot be sent from this app (null when it can). */
  unsupported: string | null;
}

type Comp = { type?: string; format?: string; text?: string; buttons?: { type?: string; url?: string }[] };

export const templateRequirements = (components: unknown): TemplateRequirements => {
  const comps = (Array.isArray(components) ? components : []) as Comp[];
  const header = comps.find((c) => c.type?.toUpperCase() === 'HEADER');
  const fmt = header?.format?.toUpperCase();
  const headerMedia = fmt === 'IMAGE' ? 'image' : fmt === 'VIDEO' ? 'video' : fmt === 'DOCUMENT' ? 'document' : undefined;
  let unsupported: string | null = null;
  if (comps.some((c) => c.type?.toUpperCase() === 'CAROUSEL')) unsupported = 'Carousel templates (several cards) are not supported yet. Use a template with one image or text only.';
  else if (fmt === 'LOCATION') unsupported = 'Location-header templates are not supported yet.';
  else if (fmt === 'TEXT' && /\{\{\d+\}\}/.test(header?.text ?? '')) unsupported = 'Templates with a variable in the header are not supported yet. Remove the {{1}} from the header.';
  else if (comps.some((c) => c.buttons?.some((b) => /\{\{\d+\}\}/.test(b.url ?? '')))) unsupported = 'Templates with a variable inside a button link are not supported yet. Use a fixed link.';
  else if (comps.some((c) => c.buttons?.some((b) => ['OTP', 'COPY_CODE', 'FLOW', 'CATALOG', 'MPM'].includes((b.type ?? '').toUpperCase())))) unsupported = 'This template uses a special button (code, flow or catalog) that is not supported yet.';
  return { headerMedia, unsupported };
};
