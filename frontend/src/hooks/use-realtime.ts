'use client';
import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/stores/auth-store';
import { refreshAccessToken } from '@/lib/api-client';

type Handler = (event: string, data: unknown) => void;

/** Sent to subscribers each time the stream (re)connects, so they can catch up on anything missed while offline. */
export const REALTIME_CONNECTED = 'realtime.connected';

/*
 * One SSE connection per browser, shared by every component that subscribes (inbox list, open thread, agent alarm…)
 * and by every tab of the same user. Browsers allow only six connections to a site over HTTP/1.1, so with one stream
 * per tab the seventh tab could not load anything. A tab joins with its first subscriber and leaves with its last.
 */
const subscribers = new Set<{ current: Handler }>();
let stop: (() => void) | null = null;

const dispatch = (event: string, data: unknown) => {
  for (const s of subscribers) { try { s.current(event, data); } catch { /* one bad handler must not break the rest */ } }
};

/** Opens the stream and keeps it open. Returns the function that closes it. */
const connect = (emit: Handler) => {
  let stopped = false;
  let ctrl: AbortController | null = null;
  let delay = 1000;
  let renewed = false; // one immediate retry per expired token; after that, wait like any other failure
  const run = async () => {
    while (!stopped) {
      ctrl = new AbortController();
      try {
        const token = useAuthStore.getState().accessToken;
        const res = await fetch('/api/v1/realtime/stream', { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, signal: ctrl.signal, cache: 'no-store' });
        if (res.status === 401 && !renewed) {
          if (await refreshAccessToken()) { renewed = true; continue; }
          return useAuthStore.getState().clear(); // the session is over: go to the sign-in page
        }
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
        delay = 1000;
        renewed = false;
        emit(REALTIME_CONNECTED, {});
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          let idx;
          while ((idx = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            let event = 'message';
            let data = '';
            for (const line of chunk.split('\n')) {
              if (line.startsWith('event: ')) event = line.slice(7);
              else if (line.startsWith('data: ')) data += line.slice(6);
            }
            if (data) { try { emit(event, JSON.parse(data)); } catch { /* ignore malformed */ } }
          }
        }
      } catch {
        if (stopped) return;
      }
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 2, 30_000);
    }
  };
  void run();
  return () => { stopped = true; ctrl?.abort(); };
};

/**
 * Joins the user's other tabs: the tab holding the lock has the stream and passes every event on, the others listen.
 * When that tab closes, the browser gives the lock to the next one, which opens the stream itself. Names carry the
 * user id, so events never reach a tab signed in as someone else. Where the browser lacks these features (they need
 * https or localhost), each tab keeps its own stream.
 */
const join = () => {
  const userId = useAuthStore.getState().me?.user.id;
  if (!userId || typeof BroadcastChannel === 'undefined' || typeof navigator === 'undefined' || !navigator.locks) return connect(dispatch);
  const name = `realtime:${userId}`;
  const channel = new BroadcastChannel(name);
  channel.onmessage = (e: MessageEvent<{ event: string; data: unknown }>) => dispatch(e.data.event, e.data.data);
  const waiting = new AbortController();
  let left = false;
  let leave = () => {};
  const lead = () => new Promise<void>((release) => {
    if (left) return release();
    const close = connect((event, data) => { dispatch(event, data); if (!left) channel.postMessage({ event, data }); });
    leave = () => { close(); release(); };
  });
  navigator.locks.request(name, { signal: waiting.signal }, lead).catch(() => {
    if (!left) leave = connect(dispatch); // the lock is unavailable: use a stream of our own
  });
  return () => { left = true; waiting.abort(); leave(); channel.close(); };
};

// The browser can keep a page alive after the user leaves it (for the Back button). Hand the stream over at once, so the
// other tabs do not wait for that page to go away, and join again if the user comes back.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { stop?.(); stop = null; });
  window.addEventListener('pageshow', (e) => { if (e.persisted && subscribers.size && !stop) stop = join(); });
}

/**
 * Subscribes to the backend SSE stream (fetch-based, so the bearer token goes in a header, never the URL).
 * Reconnects with backoff and refreshes the access token on 401.
 */
export function useRealtime(handler: Handler) {
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; }, [handler]);
  useEffect(() => {
    subscribers.add(ref);
    if (!stop) stop = join();
    return () => {
      subscribers.delete(ref);
      if (!subscribers.size && stop) { stop(); stop = null; }
    };
  }, []);
}
