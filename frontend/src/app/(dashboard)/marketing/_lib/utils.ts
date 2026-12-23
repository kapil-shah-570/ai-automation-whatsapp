import { titleCase } from '@/lib/utils';
import type { ContentType } from '@/types/api';

export const TYPES: { value: ContentType; label: string }[] = [
  { value: 'social_post', label: 'Social media post' }, { value: 'whatsapp_message', label: 'WhatsApp campaign message' }, { value: 'email_campaign', label: 'Email campaign' },
  { value: 'ad_copy', label: 'Ad copy' }, { value: 'blog_post', label: 'SEO blog post' }, { value: 'blog_outline', label: 'Blog outline' }, { value: 'offer', label: 'Promotional offer' },
  { value: 'subject_lines', label: 'Email subject lines' }, { value: 'cta_variants', label: 'Call-to-action variants' }, { value: 'hashtags', label: 'Hashtag set' },
];

export const typeLabel = (t: string) => TYPES.find((x) => x.value === t)?.label ?? titleCase(t);
