import type { Tone } from '@/components/ui';
import type { ContactStatus, ContactTopic } from './types';

export const TOPIC_LABEL: Record<ContactTopic, string> = { demo: 'Demo', sales: 'Pricing & sales', support: 'Account help', partnership: 'Partnership', other: 'Other' };
export const STATUS_LABEL: Record<ContactStatus, string> = { new: 'New', replied: 'Replied', closed: 'Closed' };
export const STATUS_TONE: Record<ContactStatus, Tone> = { new: 'blue', replied: 'green', closed: 'gray' };
