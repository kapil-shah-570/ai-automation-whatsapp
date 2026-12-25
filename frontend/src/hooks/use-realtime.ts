'use client';
import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/stores/auth-store';
import { refreshAccessToken } from '@/lib/api-client';

type Handler = (event: string, data: unknown) => void;

/** Sent to subscribers each time the stream (re)connects, so they can catch up on anything missed while offline. */
export const REALTIME_CONNECTED = 'realtime.connected';

/*
 * One SSE connection per browser tab, shared by every component that subscribes (inbox list, open thread,
 * agent alarm…). It opens with the first subscriber and closes when the last one leaves.
 */
const subscribers = new Set<{ current: Handler }>();
let stop: (() => void) | null = null;

const dispatch = (event: string, data: unknown) => {
  for (const s of subscribers) { try { s.current(event, data); } catch { /* one bad handler must not break the rest */ } }
};

const connect = () => {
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
        if (res.status === 401 && !renewed && (await refreshAccessToken())) { renewed = true; continue; }
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
        delay = 1000;
        renewed = false;
        dispatch(REALTIME_CONNECTED, {});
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
            if (data) { try { dispatch(event, JSON.parse(data)); } catch { /* ignore malformed */ } }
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
 * Subscribes to the backend SSE stream (fetch-based, so the bearer token goes in a header, never the URL).
 * Reconnects with backoff and refreshes the access token on 401.
 */
export function useRealtime(handler: Handler) {
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; }, [handler]);
  useEffect(() => {
    subscribers.add(ref);
    if (!stop) stop = connect();
    return () => {
      subscribers.delete(ref);
      if (!subscribers.size && stop) { stop(); stop = null; }
    };
  }, []);
}
