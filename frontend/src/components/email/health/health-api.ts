import type { EmailCheck } from '@/types/api';

/** GET /email/health */
export interface EmailHealth {
  contacts: { verified: number; ok: number; risky: number; bad: number; unchecked: number; waiting: number };
  delivery: { days: number; arrived: number; opened: number; sent: number; returned: number; failed: number; skipped: number; skippedBad: number; waiting: number };
  senders: { address: string; provider: string; seesReturns: boolean; fix: 'webhook' | 'mailbox' | null }[];
  openTracking: { on: boolean; possible: boolean };
}
export const HEALTH_KEY = ['email-health'];

type Shown = 'verified' | 'ok' | 'risky' | 'bad' | 'unchecked';
/** What each result means, in plain words. */
export const ADDRESS: Record<Shown, { label: string; tone: 'green' | 'blue' | 'yellow' | 'red' | 'gray'; help: string }> = {
  verified: { label: 'Verified', tone: 'green', help: 'Proven: an email arrived there, or they wrote to you.' },
  ok: { label: 'Looks good', tone: 'blue', help: 'The domain receives emails. Not proven until one arrives.' },
  risky: { label: 'Risky', tone: 'yellow', help: 'May come back: a typing mistake or a weak domain.' },
  bad: { label: 'Not working', tone: 'red', help: 'Came back before, or the domain does not exist. Always skipped.' },
  unchecked: { label: 'Not checked', tone: 'gray', help: 'Checked by itself within a few minutes.' },
};
export const addressOf = (check?: EmailCheck) => ADDRESS[!check?.status || check.status === 'unknown' ? 'unchecked' : check.status];
export const ADDRESS_FILTERS = Object.entries(ADDRESS).map(([value, a]) => ({ value, label: a.label }));
