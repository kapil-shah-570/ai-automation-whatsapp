import type { Campaign, CampaignAudience } from '@/types/api';

/** The campaign form's state, and conversion to and from the API shape. */
export interface CampaignDraft {
  name: string; description: string; channel: 'whatsapp' | 'email'; audience: CampaignAudience; purpose: 'marketing' | 'service';
  respectQuietHours: boolean; throttlePerMinute: number;
  email: { subject: string; html: string; templateId: string }; whatsapp: unknown;
}

export const draftFromCampaign = (c?: Campaign): CampaignDraft => ({
  name: c?.name ?? '', description: c?.description ?? '', channel: c?.channel ?? 'email',
  audience: c?.audience ?? { type: 'segment', segmentId: '' }, purpose: c?.purpose ?? 'marketing',
  respectQuietHours: c?.respectQuietHours ?? true, throttlePerMinute: c?.throttlePerMinute ?? 60,
  email: { subject: c?.content.email?.subject ?? '', html: c?.content.email?.html ?? '', templateId: c?.content.email?.templateId ?? '' },
  whatsapp: c?.content.whatsapp ?? null,
});

export const draftToBody = (d: CampaignDraft) => ({
  name: d.name, description: d.description || undefined, channel: d.channel, audience: d.audience, purpose: d.purpose,
  respectQuietHours: d.respectQuietHours, throttlePerMinute: d.throttlePerMinute,
  content: d.channel === 'email' ? { email: { subject: d.email.subject || undefined, html: d.email.html || undefined, templateId: d.email.templateId || undefined } } : { whatsapp: d.whatsapp ?? undefined },
});

/** Can the draft be saved: name, audience and content are filled in. */
export const draftValid = (d: CampaignDraft) =>
  !!d.name.trim() && (d.audience.type === 'segment' ? !!d.audience.segmentId : d.audience.type === 'rules' ? d.audience.rules.conditions.length > 0 : d.audience.type === 'all' || d.audience.type === 'file' || d.audience.customerIds.length > 0) &&
  (d.channel === 'email' ? !!(d.email.templateId || (d.email.subject && d.email.html)) : !!d.whatsapp);
