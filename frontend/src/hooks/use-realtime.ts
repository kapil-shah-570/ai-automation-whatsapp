'use client';
import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/stores/auth-store';
import { refreshAccessToken } from '@/lib/api-client';

type Handler = (event: string, data: unknown) => void;

/**
 * Subscribes to the backend SSE stream using fetch (so the bearer token goes in a header, never the URL).
 * Reconnects with backoff; refreshes the access token on 401.
 */
export function useRealtime(handler: Handler) {
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; }, [handler]);
  useEffect(() => {
    let stopped = false;
    let ctrl: AbortController | null = null;
    let delay = 1000;
    const run = async () => {
      while (!stopped) {
        ctrl = new AbortController();
        try {
          const token = useAuthStore.getState().accessToken;
          const res = await fetch('/api/v1/realtime/stream', { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, signal: ctrl.signal, cache: 'no-store' });
          if (res.status === 401) { await refreshAccessToken(); continue; }
          if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
          delay = 1000;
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
              if (data) { try { ref.current(event, JSON.parse(data)); } catch { /* ignore malformed */ } }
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
  }, []);
}
