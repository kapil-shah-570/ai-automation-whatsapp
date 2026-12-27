import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginForm } from '@/app/(auth)/login/_components/login-form';
import { useAuthStore } from '@/stores/auth-store';

const nav = vi.hoisted(() => ({ replace: vi.fn(), query: '' }));
const router = vi.hoisted(() => ({ replace: (to: string) => nav.replace(to) }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams(nav.query) }));

const reply = (status: number, data?: unknown) => new Response(JSON.stringify(status < 400 ? { success: true, data } : { success: false, error: { code: 'X', message: 'x' } }), { status, headers: { 'Content-Type': 'application/json' } });
let signedIn = false;
beforeEach(() => {
  signedIn = false; nav.query = ''; nav.replace.mockClear();
  useAuthStore.setState({ accessToken: null, me: null, status: 'loading' });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (!signedIn ? reply(401) : url.endsWith('/refresh') ? reply(200, { accessToken: 't' }) : reply(200, { user: {} }))));
});
afterEach(() => vi.unstubAllGlobals());

describe('sign-in page', () => {
  it('goes straight to the app when this browser is already signed in', async () => {
    signedIn = true; nav.query = 'next=/customers';
    render(<LoginForm />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/customers'));
  });
  it('stays for people who are not, and moves on after they sign in in another tab', async () => {
    render(<LoginForm />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(nav.replace).not.toHaveBeenCalled();
    signedIn = true;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/dashboard'));
  });
  it('shows and hides the password', async () => {
    render(<LoginForm />);
    const box = screen.getByLabelText('Password');
    await userEvent.type(box, 'Secret123');
    expect(box).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(box).toHaveAttribute('type', 'text');
    expect(box).toHaveValue('Secret123');
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(box).toHaveAttribute('type', 'password');
  });
});
