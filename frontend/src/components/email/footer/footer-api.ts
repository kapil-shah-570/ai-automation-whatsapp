'use client';
import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

export const SOCIALS = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['x', 'X (Twitter)']] as const;
export type SocialKey = (typeof SOCIALS)[number][0];

export interface EmailFooter {
  enabled: boolean; style: 'simple' | 'branded'; align: 'left' | 'center' | 'right'; color: string; textColor: string; showLogo: boolean; logo: string; onReplies: boolean;
  name: string; tagline: string; phone: string; whatsapp: string; email: string; websites: string[]; address: string; note: string;
  social: Partial<Record<SocialKey, string>>;
}
export interface FooterInfo { footer: EmailFooter; brand: { color?: string; logoUrl?: string }; saved: boolean }
interface Shown { html: string; text: string; hasFooter: boolean }

export const useFooter = () => useQuery({ queryKey: ['email-footer'], queryFn: () => api.get<FooterInfo>('/email/footer'), staleTime: 60_000 });

const useDebounced = (value: string, ms = 350) => {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
};

/** The server's own rendering of an email with a footer: the saved one, or a draft being designed. */
export const useFooterPreview = (mail: { html: string; text?: string }, purpose: 'marketing' | 'service', opts: { draft?: EmailFooter; enabled?: boolean } = {}) => {
  const body = useDebounced(JSON.stringify({ html: mail.html, text: mail.text, purpose, footer: opts.draft }));
  return useQuery({
    queryKey: ['email-footer', 'preview', body], enabled: (opts.enabled ?? true) && !!mail.html, placeholderData: keepPreviousData, retry: false,
    queryFn: () => api.post<Shown>('/email/footer/preview', JSON.parse(body)),
  });
};

/** An email being written, with the business's footer when it has one switched on; otherwise unchanged. */
export const useWithFooter = <T extends { html: string; text: string }>(mail: T, purpose: 'marketing' | 'service'): T => {
  const on = !!useFooter().data?.footer?.enabled && !!mail.html;
  const q = useFooterPreview(mail, purpose, { enabled: on });
  return on && q.data?.html ? { ...mail, html: q.data.html, text: q.data.text } : mail;
};
