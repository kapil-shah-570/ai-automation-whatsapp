import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuditView } from '@/app/(dashboard)/audit-logs/_components/audit-view';
import { TeamView } from '@/app/(dashboard)/team/_components/team-view';
import { useAuthStore } from '@/stores/auth-store';
import type { Me } from '@/types/api';

let search = '';
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: push }), usePathname: () => '/page', useSearchParams: () => new URLSearchParams(search) }));

const meta = { page: 1, limit: 25, total: 1, pages: 1 };
const signup = { id: 's1', fullName: 'Nima New', email: 'nima@new.dev', organization: 'New Co', method: 'email', createdAt: '2026-01-02T03:04:05Z', status: 'pending', decidedAt: null, decidedBy: null, rejectReason: null };
const person = { id: 'u1', fullName: 'Sam Staff', email: 'sam@t.dev', role: 'employee', status: 'active', organization: 'Org', online: false, lastSeenAt: null, signins: 2, actions: 7, failed: 1, lastAt: null };
const entry = { id: 'l1', at: '2026-01-02T03:04:05Z', organization: 'Org', person: { id: 'b', name: 'Bina Boss', email: 'b@t.dev' }, email: null, target: { id: 'u1', name: 'Sam Staff', email: 'sam@t.dev' }, action: 'user.updated', kind: 'people', title: 'Changed role', details: 'role: viewer', failed: false, ip: null };
const calls: string[] = [];
const show = (ui: React.ReactNode, platformOwner: boolean) => {
  useAuthStore.setState({ accessToken: 't', status: 'authenticated', me: { user: { id: 'b' }, permissions: ['users:read', 'users:manage', 'audit:read'], platformOwner } as unknown as Me });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
};
beforeEach(() => {
  search = ''; calls.length = 0; push.mockClear();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method} ${url.replace('/api/v1', '')}`);
    const data = url.includes('/accept') ? { email: signup.email, emailDelivered: true } : url.includes('/roles') ? { roles: [], assignable: [] } : url.includes('/admin/signups') ? [signup] : url.includes('/audit-logs/people') ? [person] : url.includes('/audit-logs?') ? [entry] : url.includes('/users/u1') ? person : [];
    return new Response(JSON.stringify({ success: true, data, meta }), { headers: { 'content-type': 'application/json' } });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('team and invitations', () => {
  it('shows the owner waiting signups first and accepts one', async () => {
    show(<TeamView />, true);
    const row = (await screen.findByText('Nima New')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(calls).toContain('POST /admin/signups/s1/accept'));
  });

  it('does not show or load signup requests for other admins', async () => {
    show(<TeamView />, false);
    expect(await screen.findByRole('tab', { name: /Invitations/ })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Signup requests/ })).toBeNull();
    expect(calls.some((c) => c.includes('/admin/signups'))).toBe(false);
  });
});

describe('audit logs', () => {
  it('lists people and opens one', async () => {
    show(<AuditView />, false);
    await userEvent.click(await screen.findByRole('button', { name: 'Sam Staff' }));
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/page?user=u1');
  });

  it('shows one person\'s records with whose account was changed', async () => {
    search = 'user=u1';
    show(<AuditView />, false);
    expect(await screen.findByText('Changed role')).toBeInTheDocument();
    expect(screen.getByText('Account: Sam Staff (sam@t.dev)')).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith('GET /audit-logs?') && c.includes('userId=u1'))).toBe(true);
  });
});
