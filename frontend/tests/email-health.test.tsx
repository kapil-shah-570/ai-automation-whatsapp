import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HealthTab } from '@/components/email/health';
import { useAuthStore } from '@/stores/auth-store';
import type { Me } from '@/types/api';

const health = {
  contacts: { verified: 4, ok: 3, risky: 2, bad: 1, unchecked: 0, waiting: 0 },
  delivery: { days: 30, arrived: 11, opened: 5, sent: 22, returned: 6, failed: 1, skipped: 9, skippedBad: 7, waiting: 0 },
  senders: [{ address: 'me@own.test', provider: 'smtp', seesReturns: false, fix: 'mailbox' }], openTracking: { on: false, possible: false },
};
const contact = { _id: 'c1', fullName: 'Sam', email: 'sam@gmial.com', tags: [], emailCheck: { status: 'bad', reason: 'gmial.com does not exist', suggestion: 'sam@gmail.com' } };
let calls: { method: string; url: string; body?: unknown }[] = [];
const show = (permissions: string[]) => {
  useAuthStore.setState({ accessToken: 't', status: 'authenticated', me: { user: { id: 'b' }, permissions } as unknown as Me });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><HealthTab /></QueryClientProvider>);
};
beforeEach(() => {
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const data = url.includes('/email/health') ? health : url.includes('/customers?') ? [contact] : url.includes('/counts') ? { all: 0, done: 0, pending: 0, problem: 0 } : url.includes('/files') ? { total: 0, withoutFile: 0, files: [] } : [];
    return new Response(JSON.stringify({ success: true, data, meta: { page: 1, limit: 10, total: 1, totalPages: 1 } }), { headers: { 'content-type': 'application/json' } });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('email delivery page', () => {
  it('shows what arrived, names bad addresses with the reason and corrects a typing mistake', async () => {
    show(['campaigns:read', 'customers:read', 'customers:write', 'email:manage']);
    expect(await screen.findByRole('button', { name: /Came back\s*6/ })).toBeInTheDocument();
    expect(screen.getByText('me@own.test')).toBeInTheDocument();
    expect(await screen.findByText('gmial.com does not exist')).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes('emailStatus=bad'))).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Use sam@gmail.com' }));
    await waitFor(() => expect(calls).toContainEqual(expect.objectContaining({ method: 'PATCH', url: expect.stringContaining('/customers/c1'), body: { email: 'sam@gmail.com' } })));
    await userEvent.click(screen.getByRole('button', { name: /Skipped\s*9/ }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('/messaging/history?') && c.url.includes('status=blocked'))).toBe(true));
    await userEvent.click(screen.getByRole('button', { name: 'Check all now' }));
    await waitFor(() => expect(calls).toContainEqual(expect.objectContaining({ method: 'POST', url: expect.stringContaining('/email/health/check'), body: { again: true } })));
  });

  it('people who may only read cannot change anything', async () => {
    show(['campaigns:read', 'customers:read']);
    expect(await screen.findByText('gmial.com does not exist')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Use sam|Check all/ })).toBeNull();
    expect(screen.getByRole('switch', { name: 'See when bulk emails are opened' })).toBeDisabled();
  });
});
