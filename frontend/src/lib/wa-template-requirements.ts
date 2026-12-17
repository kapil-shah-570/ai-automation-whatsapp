import type { WaTemplate } from '@/types/api';

/** Mirrors backend template-requirements.ts: what a template needs at send time. */
export const templateRequirements = (t: WaTemplate) => {
  const comps = t.components as { type?: string; format?: string; text?: string; buttons?: { type?: string; url?: string }[] }[];
  const header = comps.find((c) => c.type?.toUpperCase() === 'HEADER');
  const fmt = header?.format?.toUpperCase();
  const headerMedia = fmt === 'IMAGE' ? 'image' : fmt === 'VIDEO' ? 'video' : fmt === 'DOCUMENT' ? 'document' : undefined;
  let unsupported: string | null = null;
  if (comps.some((c) => c.type?.toUpperCase() === 'CAROUSEL')) unsupported = 'Carousel (several cards) is not supported yet';
  else if (fmt === 'LOCATION') unsupported = 'Location header is not supported yet';
  else if (fmt === 'TEXT' && /\{\{\d+\}\}/.test(header?.text ?? '')) unsupported = 'Variable in the header is not supported yet';
  else if (comps.some((c) => c.buttons?.some((b) => /\{\{\d+\}\}/.test(b.url ?? '')))) unsupported = 'Variable in a button link is not supported yet';
  else if (comps.some((c) => c.buttons?.some((b) => ['OTP', 'COPY_CODE', 'FLOW', 'CATALOG', 'MPM'].includes((b.type ?? '').toUpperCase())))) unsupported = 'Special button (code, flow, catalog) is not supported yet';
  return { headerMedia: headerMedia as 'image' | 'video' | 'document' | undefined, unsupported };
};
