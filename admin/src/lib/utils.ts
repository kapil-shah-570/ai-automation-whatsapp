import clsx, { type ClassValue } from 'clsx';
export const cn = (...v: ClassValue[]) => clsx(v);

export const formatDate = (d?: string | Date | null, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) =>
  d ? new Intl.DateTimeFormat(undefined, opts).format(new Date(d)) : '—';
export const formatDateTime = (d?: string | Date | null) => formatDate(d, { dateStyle: 'medium', timeStyle: 'short' });
export const formatNumber = (n?: number | null) => (n === undefined || n === null ? '—' : new Intl.NumberFormat().format(n));
export const formatPercent = (n?: number | null, digits = 1) => (n === undefined || n === null || Number.isNaN(n) ? '—' : `${(n * 100).toFixed(digits)}%`);
export const timeAgo = (d?: string | Date | null) => {
  if (!d) return '—';
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [[60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [4.35, 'week'], [12, 'month'], [Infinity, 'year']];
  let v = -s;
  for (const [n, unit] of steps) {
    if (Math.abs(v) < n) return rtf.format(Math.round(v), unit);
    v /= n;
  }
  return formatDate(d);
};
export const titleCase = (s?: string) => (s ?? '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const toQuery = (params: Record<string, unknown>) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => sp.append(k, String(x)));
    else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
};

/** Human-friendly send duration at a given throttle, e.g. "2 h 47 min". */
export const sendDuration = (count: number, perMinute: number) => {
  const min = Math.ceil(count / Math.max(1, perMinute));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${h} h ${min % 60} min`;
};
