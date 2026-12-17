import { useSyncExternalStore } from 'react';

const noop = () => () => {};

/** The computer's timezone (e.g. "Asia/Kathmandu"). Null during server render to avoid hydration mismatches. */
export const useBrowserTimezone = () =>
  useSyncExternalStore(noop, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => null);
