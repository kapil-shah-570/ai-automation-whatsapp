import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api-client';
import { forgetActivity, markActive, trackActivity, wasIdleTooLong } from '@/lib/activity';
import { loadSession } from '@/lib/auth';
import { useAuthStore } from '@/stores/auth-store';

const reply = (status: number, data?: unknown) => new Response(JSON.stringify(status < 400 ? { success: true, data } : { success: false, error: { code: 'X', message: 'x' } }), { status, headers: { 'Content-Type': 'application/json' } });
const status = () => useAuthStore.getState().status;

beforeEach(() => { vi.useFakeTimers(); forgetActivity(); useAuthStore.setState({ accessToken: null, me: null, status: 'loading' }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('session', () => {
  it('survives a server restart while the page loads', async () => {
    let down = 2;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (down-- > 0 ? new Response('Bad gateway', { status: 502 }) : url.endsWith('/refresh') ? reply(200, { accessToken: 't' }) : reply(200, { user: {} }))));
    const p = loadSession();
    await vi.advanceTimersByTimeAsync(10_000);
    await p;
    expect(status()).toBe('authenticated');
  });
  it('ends when the server says it is over', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(401)));
    await loadSession();
    expect(status()).toBe('anonymous');
  });
  it('tells the server how long nobody used the app; clicks count as use, background renewals do not', async () => {
    const DAY = 86_400_000;
    const sent: number[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.endsWith('/refresh')) return reply(401);
      sent.push(JSON.parse(String(init?.body)).idleMs);
      return reply(200, { accessToken: 't' });
    }));
    markActive();
    vi.setSystemTime(Date.now() + 6 * DAY);
    await api.get('/notifications').catch(() => null);
    const stop = trackActivity();
    window.dispatchEvent(new Event('pointerdown'));
    stop();
    await api.get('/notifications').catch(() => null);
    expect(sent).toEqual([6 * DAY, 0]);
    expect(wasIdleTooLong()).toBe(false);
    vi.setSystemTime(Date.now() + 7 * DAY);
    expect(wasIdleTooLong()).toBe(true);
  });
  it('is kept when a renewal in the middle of work hits a busy server', async () => {
    useAuthStore.setState({ accessToken: 'old', status: 'authenticated' });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/refresh') ? reply(429) : reply(401))));
    await expect(api.get('/customers')).rejects.toThrow(/busy/);
    expect(status()).toBe('authenticated');
  });
});
