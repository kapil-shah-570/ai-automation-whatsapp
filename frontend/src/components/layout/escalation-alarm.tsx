'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, ChevronDown, ChevronUp, ShieldAlert, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui';
import { REALTIME_CONNECTED, useRealtime } from '@/hooks/use-realtime';
import { api, errorMessage } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { timeAgo } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { PendingEscalation } from '@/types/api';

const KEY = ['escalations', 'pending'];
const RING_EVERY_MS = 4000;
const MUTE_KEY = 'aba:alarm-muted';

/** Hand-offs no agent has acknowledged yet (shared by the alarm and the inbox). */
export function usePendingEscalations() {
  const can = usePermission();
  return useQuery({
    queryKey: KEY,
    queryFn: () => api.get<PendingEscalation[]>('/conversations/escalations/pending'),
    enabled: can('conversations:read'),
    refetchInterval: 30_000, // safety net if a realtime event is missed
  });
}

/** A short two-tone alert, made in the browser (no audio file to load). */
const ring = (ctx: AudioContext) => {
  const t = ctx.currentTime;
  [[880, 0], [660, 0.18], [880, 0.36]].forEach(([freq, at]) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq!;
    gain.gain.setValueAtTime(0.0001, t + at!);
    gain.gain.exponentialRampToValueAtTime(0.25, t + at! + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + at! + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t + at!);
    osc.stop(t + at! + 0.17);
  });
};

/**
 * Agent alarm for conversations the AI handed to a person: a repeating sound, a popup on every
 * dashboard page, a desktop notification and a flashing tab title, until someone acknowledges it.
 */
export function EscalationAlarm() {
  const can = usePermission();
  const enabled = can('conversations:reply');
  const qc = useQueryClient();
  const router = useRouter();
  const path = usePathname();
  const pending = usePendingEscalations();
  const items = enabled ? pending.data ?? [] : [];
  const [muted, setMuted] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifyPerm, setNotifyPerm] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => {
    setMuted(sessionStorage.getItem(MUTE_KEY) === '1'); // eslint-disable-line react-hooks/set-state-in-effect -- read browser-only state after mount
    setNotifyPerm(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  }, []);

  // Browsers only allow sound after the person has interacted with the page: unlock on the first click or key.
  useEffect(() => {
    if (!enabled) return;
    const unlock = () => {
      if (!audio.current) { try { audio.current = new AudioContext(); } catch { return; } }
      void audio.current.resume();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, [enabled]);
  const beep = useCallback(() => {
    const ctx = audio.current;
    if (ctx && ctx.state === 'running') ring(ctx);
  }, []);

  const onEvent = useCallback((event: string, data: unknown) => {
    if (!enabled) return;
    const d = (data ?? {}) as { conversationId?: string; customerName?: string; reason?: string; escalationCleared?: boolean };
    if (event === 'conversation.escalated') {
      void qc.invalidateQueries({ queryKey: KEY });
      setCollapsed(false);
      if (!muted) beep();
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
        const n = new Notification(`Human needed: ${d.customerName ?? 'Customer'}`, { body: d.reason ?? 'The AI handed this conversation to your team.', tag: `esc-${d.conversationId}`, requireInteraction: true });
        n.onclick = () => { window.focus(); router.push(`/conversations?id=${d.conversationId}`); n.close(); };
      }
    } else if (event === 'conversation.acknowledged' || event === REALTIME_CONNECTED || (event === 'conversation.updated' && d.escalationCleared)) {
      void qc.invalidateQueries({ queryKey: KEY });
    }
  }, [enabled, qc, muted, beep, router]);
  useRealtime(onEvent);

  // Keep ringing while anything is unacknowledged.
  const count = items.length;
  useEffect(() => {
    if (!count || muted) return;
    beep();
    const t = setInterval(beep, RING_EVERY_MS);
    return () => clearInterval(t);
  }, [count, muted, beep]);

  // Flash the tab title so the alert is seen from another tab.
  useEffect(() => {
    if (!count) return;
    const base = document.title.replace(/^🔴 \(\d+\) Human needed · /, '');
    let on = false;
    const t = setInterval(() => { on = !on; document.title = on ? `🔴 (${count}) Human needed · ${base}` : base; }, 1000);
    return () => { clearInterval(t); document.title = base; };
  }, [count]);

  const ack = useMutation({
    mutationFn: (ids: string[]) => Promise.all(ids.map((id) => api.post(`/conversations/${id}/acknowledge`))),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: KEY }); void qc.invalidateQueries({ queryKey: ['conversations'] }); },
    onError: (e) => toast.error('Could not acknowledge', errorMessage(e)),
  });
  const openOne = (id: string) => {
    ack.mutate([id]);
    router.push(`/conversations?id=${id}`);
  };
  const toggleMute = () => { const v = !muted; setMuted(v); sessionStorage.setItem(MUTE_KEY, v ? '1' : '0'); };
  const askNotify = async () => { if (typeof Notification !== 'undefined') setNotifyPerm(await Notification.requestPermission()); };

  if (!count) return null;
  const shown = items.slice(0, 3);
  const onInbox = path?.startsWith('/conversations');
  return (
    <div role="alertdialog" aria-live="assertive" aria-label="Conversations need a human" className="fixed right-4 bottom-4 z-50 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-red-300 bg-surface shadow-2xl ring-4 ring-red-500/20 dark:border-red-800">
      <div className="flex items-center gap-2 bg-red-600 px-3 py-2 text-white">
        <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" /></span>
        <ShieldAlert className="h-4 w-4" />
        <p className="flex-1 text-sm font-semibold">Human assistance required{count > 1 ? ` (${count})` : ''}</p>
        <button onClick={toggleMute} className="rounded p-1 hover:bg-white/15" title={muted ? 'Turn the alarm sound on' : 'Mute the alarm sound (the alert stays until acknowledged)'} aria-label={muted ? 'Unmute alarm' : 'Mute alarm'}>{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</button>
        <button onClick={() => setCollapsed(!collapsed)} className="rounded p-1 hover:bg-white/15" aria-label={collapsed ? 'Expand' : 'Collapse'}>{collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</button>
      </div>
      {!collapsed && <>
        <ul className="max-h-72 divide-y divide-default overflow-y-auto">
          {shown.map((e) => (
            <li key={e.conversationId} className="px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-2"><p className="truncate text-sm font-semibold">{e.customerName}</p><span className="shrink-0 text-[11px] text-muted">{e.channel === 'email' ? 'Email' : 'WhatsApp'} · {timeAgo(e.at)}</span></div>
              <p className="mt-0.5 line-clamp-2 text-xs text-red-700 dark:text-red-300">{e.reason}</p>
              {e.preview && <p className="mt-0.5 truncate text-xs text-muted">“{e.preview}”</p>}
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="danger" className="h-7 px-2.5 text-xs" onClick={() => openOne(e.conversationId)}>Open &amp; acknowledge</Button>
                <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => ack.mutate([e.conversationId])} loading={ack.isPending && ack.variables?.includes(e.conversationId)}><BellOff className="h-3.5 w-3.5" />Acknowledge</Button>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2 border-t border-default bg-surface-2/60 px-3 py-2 text-xs">
          {count > shown.length && <span className="text-muted">+{count - shown.length} more</span>}
          {!onInbox && <button className="font-medium text-brand-600 hover:underline" onClick={() => router.push('/conversations')}>Open inbox</button>}
          {notifyPerm === 'default' && <button className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline" onClick={askNotify}><Bell className="h-3 w-3" />Desktop alerts</button>}
          {count > 1 && <button className="ml-auto font-medium text-red-700 hover:underline dark:text-red-300" onClick={() => ack.mutate(items.map((i) => i.conversationId))}>Acknowledge all</button>}
        </div>
      </>}
    </div>
  );
}
