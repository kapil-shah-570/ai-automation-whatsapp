export type ContactStatus = 'new' | 'replied' | 'closed';
export type ContactTopic = 'demo' | 'sales' | 'support' | 'partnership' | 'other';

/** A message sent from the public website's contact form. */
export interface ContactMessage {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  topic: ContactTopic;
  message: string;
  status: ContactStatus;
  note?: string;
  createdAt: string;
}
