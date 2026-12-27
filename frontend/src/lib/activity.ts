/*
 * When the person last did something here, shared by all tabs. Open tabs talk to the server by themselves,
 * so the server is told this time and can end sessions nobody uses.
 */
const KEY = 'aba-last-active';
/** For the sign-in message only. The server decides (REFRESH_TOKEN_TTL_DAYS in backend/.env): keep both the same. */
export const IDLE_LIMIT_DAYS = 7;
const WRITE_EVERY_MS = 10_000;
let memory = 0; // used when the browser blocks storage

const lastActive = () => {
  try { return Math.max(memory, Number(localStorage.getItem(KEY)) || 0); } catch { return memory; }
};

export const markActive = () => {
  const now = Date.now();
  if (now - memory < WRITE_EVERY_MS && now >= memory) return;
  memory = now;
  try { localStorage.setItem(KEY, String(now)); } catch { /* storage blocked */ }
};

/** After signing out on purpose there is nothing to explain on the sign-in page. */
export const forgetActivity = () => {
  memory = 0;
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
};

/** Milliseconds since the last use; 0 when unknown. */
export const idleMs = () => { const t = lastActive(); return t ? Math.max(0, Date.now() - t) : 0; };
export const wasIdleTooLong = () => idleMs() >= IDLE_LIMIT_DAYS * 86_400_000;

/** Someone signed in on this browser lately and has not signed out: worth asking the server whether the session is still open. */
export const maybeSignedIn = () => lastActive() > 0 && !wasIdleTooLong();
/** Runs when another tab signs in or out. Returns the function that stops it. */
export const onOtherTab = (fn: () => void) => {
  const on = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    if (e.newValue === null) memory = 0;
    fn();
  };
  window.addEventListener('storage', on);
  return () => window.removeEventListener('storage', on);
};

const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
/** Counts clicks, typing and scrolling as use. Returns the function that stops it. */
export const trackActivity = () => {
  for (const e of EVENTS) window.addEventListener(e, markActive, { passive: true, capture: true });
  return () => { for (const e of EVENTS) window.removeEventListener(e, markActive, { capture: true }); };
};
