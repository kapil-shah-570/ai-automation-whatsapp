import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { HeaderActions } from '@/components/marketing/layout/header-actions';
import { StartLink } from '@/components/marketing/sections/start-link';
import { SessionCheck } from '@/hooks/use-signed-in';
import { forgetActivity } from '@/lib/activity';
import { useAuthStore } from '@/stores/auth-store';

const KEY = 'aba-last-active';
const reply = (status: number, data?: unknown) => new Response(JSON.stringify(status < 400 ? { success: true, data } : { success: false, error: { code: 'X', message: 'x' } }), { status, headers: { 'Content-Type': 'application/json' } });
let open = false;
beforeEach(() => {
  open = false; forgetActivity();
  useAuthStore.setState({ accessToken: null, me: null, status: 'loading' });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (!open ? reply(401) : url.endsWith('/refresh') ? reply(200, { accessToken: 't' }) : reply(200, { user: {} }))));
});
afterEach(() => vi.unstubAllGlobals());
const page = () => render(<><SessionCheck /><HeaderActions /><StartLink /></>);
const dashboards = () => screen.queryAllByRole('link', { name: /open dashboard/i });

describe('public website', () => {
  it('offers the dashboard when signed in from another tab, and sign-in again after signing out there', async () => {
    open = true; localStorage.setItem(KEY, String(Date.now()));
    page();
    expect(dashboards()).toHaveLength(2); // at once, before the server answers
    dashboards().forEach((l) => expect(l).toHaveAttribute('href', '/dashboard'));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('authenticated'));
    expect(screen.queryByText('Log in')).toBeNull();
    localStorage.removeItem(KEY);
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: null })); });
    expect(screen.getByText('Log in')).toBeInTheDocument();
    expect(dashboards()).toHaveLength(0);
  });
  it('shows sign-in when the remembered session is over', async () => {
    localStorage.setItem(KEY, String(Date.now()));
    page();
    expect(await screen.findByText('Log in')).toBeInTheDocument();
  });
  it('asks the server nothing for ordinary visitors', () => {
    page();
    expect(screen.getByText('Log in')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
