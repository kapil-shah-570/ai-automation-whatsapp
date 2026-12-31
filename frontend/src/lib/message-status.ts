/** Message statuses in plain words, with a colour, for non-technical users. */
export const MESSAGE_STATUS: Record<string, { label: string; tone: 'gray' | 'green' | 'red' | 'yellow' | 'blue' | 'purple'; help: string }> = {
  queued: { label: 'Waiting to send', tone: 'gray', help: 'In the line to go out. Large sends are spread out over time.' },
  pending_approval: { label: 'Needs approval', tone: 'yellow', help: 'A manager must approve it first.' },
  sent: { label: 'Sent', tone: 'blue', help: 'Handed to WhatsApp / the email service. Not confirmed yet that it arrived.' },
  delivered: { label: 'Delivered', tone: 'green', help: 'Arrived on the phone / in the inbox.' },
  read: { label: 'Read', tone: 'purple', help: 'The person opened it.' },
  received: { label: 'Received', tone: 'blue', help: 'A message from the customer.' },
  failed: { label: 'Failed', tone: 'red', help: 'Could not be delivered. See the reason.' },
  blocked: { label: 'Not sent', tone: 'yellow', help: 'Skipped on purpose (no consent, unsubscribed, address does not work, weekly limit...).' },
  cancelled: { label: 'Cancelled', tone: 'gray', help: 'Stopped before it was sent.' },
};

export const messageStatus = (s: string) => MESSAGE_STATUS[s] ?? { label: s, tone: 'gray' as const, help: '' };
