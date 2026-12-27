import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Minimal stand-ins for the two browser features that jsdom does not have. */
class FakeChannel {
  static open = new Set<FakeChannel>();
  onmessage: ((e: { data: unknown }) => void) | null = null;
  constructor(readonly name: string) { FakeChannel.open.add(this); }
  postMessage(data: unknown) { for (const c of FakeChannel.open) if (c !== this && c.name === this.name) c.onmessage?.({ data }); }
  close() { FakeChannel.open.delete(this); }
}
const fakeLocks = () => {
  const queues = new Map<string, Promise<unknown>>();
  return {
    request: (name: string, opts: { signal: AbortSignal }, cb: () => Promise<unknown>) => {
      const turn = (queues.get(name) ?? Promise.resolve()).then(() => { if (opts.signal.aborted) throw new Error('aborted'); return cb(); });
      queues.set(name, turn.catch(() => undefined));
      return turn;
    },
  };
};

let streams: { send: (event: string, data: unknown) => void; closed: boolean }[];
const live = () => streams.filter((s) => !s.closed);

beforeEach(() => {
  streams = [];
  FakeChannel.open.clear();
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  Object.defineProperty(navigator, 'locks', { value: fakeLocks(), configurable: true });
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (c) => { ctrl = c; } });
    const s = { closed: false, send: (event: string, data: unknown) => ctrl.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)) };
    init.signal!.addEventListener('abort', () => { s.closed = true; ctrl.error(new Error('aborted')); });
    streams.push(s);
    return { ok: true, status: 200, body };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, 'locks'); });

/** Each call loads its own copy of the module, as each browser tab does. */
const openTab = async (userId: string) => {
  vi.resetModules();
  const { useAuthStore } = await import('@/stores/auth-store');
  useAuthStore.setState({ accessToken: 't', status: 'authenticated', me: { user: { id: userId } } as never });
  const { useRealtime } = await import('@/hooks/use-realtime');
  const got: string[] = [];
  const { unmount } = renderHook(() => useRealtime((event) => { got.push(event); }));
  return { got, close: unmount };
};

describe('live updates across tabs', () => {
  it('uses one connection for all tabs of a user, and another tab takes over when the first closes', async () => {
    const tabs: Awaited<ReturnType<typeof openTab>>[] = [];
    for (let i = 0; i < 8; i++) tabs.push(await openTab('u1'));
    await waitFor(() => expect(live()).toHaveLength(1));
    live()[0]!.send('message.created', {});
    await waitFor(() => { for (const t of tabs) expect(t.got.filter((e) => e === 'message.created')).toHaveLength(1); });

    tabs[0]!.close();
    await waitFor(() => { expect(streams).toHaveLength(2); expect(live()).toHaveLength(1); });
    live()[0]!.send('message.status', {});
    await waitFor(() => { for (const t of tabs.slice(1)) expect(t.got.filter((e) => e === 'message.status')).toHaveLength(1); });
    expect(tabs[0]!.got).not.toContain('message.status');
  });

  it('hands the connection over when the page is left, and joins again on Back', async () => {
    const tab = await openTab('u1');
    await waitFor(() => expect(live()).toHaveLength(1));
    window.dispatchEvent(new Event('pagehide'));
    expect(live()).toHaveLength(0);
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    await waitFor(() => expect(live()).toHaveLength(1));
    live()[0]!.send('message.created', {});
    await waitFor(() => expect(tab.got).toContain('message.created'));
  });

  it('never passes events to a tab signed in as someone else', async () => {
    const a = await openTab('u1');
    const b = await openTab('u2');
    await waitFor(() => expect(live()).toHaveLength(2));
    live()[0]!.send('message.created', {});
    await waitFor(() => expect(a.got).toContain('message.created'));
    expect(b.got).not.toContain('message.created');
  });

  it('keeps a connection per tab where the browser cannot share one', async () => {
    Reflect.deleteProperty(navigator, 'locks');
    await openTab('u1');
    await openTab('u1');
    await waitFor(() => expect(live()).toHaveLength(2));
  });
});
