import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const list = vi.fn();
vi.mock('@/lib/api-client', () => ({ api: { list: (p: string) => list(p), get: () => Promise.resolve({ files: [], all: 0, done: 0, pending: 0, problem: 0 }) }, errorMessage: (e: Error) => e.message }));
import { MessageLog } from '@/components/messages';
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const person = { id: 'a-whatsapp', channel: 'whatsapp', conversationId: 'c1', customer: { _id: 'a', fullName: 'Sita', phone: '+977' }, sent: 1, received: 1, waiting: 0, notSent: 0, lastAt: '2026-12-29T00:00:00Z', needs_reply: true, replied: true, no_reply: false, problem: false, last: { direction: 'inbound', status: 'received', source: 'customer', text: 'How much?' } };
const message = { _id: 'm1', channel: 'whatsapp', direction: 'outbound', type: 'text', body: 'Single message', status: 'sent', source: 'agent', createdAt: '2026-12-29T00:00:00Z' };
const show = (initial?: Record<string, unknown>) => {
  list.mockImplementation((p: string) => Promise.resolve(p.startsWith('/messaging/people')
    ? { data: [person], meta: { page: 1, limit: 25, total: 1, pages: 1, counts: { all: 9, needs_reply: 1, replied: 2, no_reply: 6, waiting: 0, problem: 0 } } }
    : { data: [message], meta: { page: 1, limit: 25, total: 1, pages: 1 } }));
  render(<QueryClientProvider client={new QueryClient()}><MessageLog initial={initial} /></QueryClientProvider>);
};

describe('Message history', () => {
  it('starts with people, filters by who needs a reply, links to the chat, and switches to every message', async () => {
    show();
    expect((await screen.findByRole('link', { name: 'Reply' })).getAttribute('href')).toBe('/conversations?id=c1');
    fireEvent.click(screen.getByRole('tab', { name: /No reply yet/ }));
    await waitFor(() => expect(list.mock.calls.at(-1)![0]).toContain('show=no_reply'));
    fireEvent.click(screen.getByText('Every message'));
    expect(await screen.findByText('Single message')).toBeTruthy();
  });
  it('a link to one status opens the messages', async () => {
    show({ status: 'pending' });
    expect(await screen.findByText('Single message')).toBeTruthy();
    expect(list.mock.calls.every((c) => String(c[0]).startsWith('/messaging/history'))).toBe(true);
  });
});
