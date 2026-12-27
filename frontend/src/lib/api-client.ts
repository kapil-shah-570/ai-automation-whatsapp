import { useAuthStore } from '@/stores/auth-store';
import { idleMs } from '@/lib/activity';
import type { ApiEnvelope, PageMeta } from '@/types/api';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

const BASE = '/api/v1';
let refreshing: Promise<string | null> | null = null;

/**
 * Single-flight refresh using the httpOnly cookie. Null = the session is over. Throws when the server could not answer
 * (restarting, busy, offline): the session may still be fine, so nobody is signed out for that.
 * idle: time since the person last did something; the server ends sessions that are not used.
 */
export const refreshAccessToken = (idle = idleMs()): Promise<string | null> => {
  refreshing ??= fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idleMs: idle }) })
    .then(async (r) => {
      if (r.status === 401 || r.status === 403) return null;
      if (!r.ok) throw new ApiError(r.status, 'SESSION_CHECK_FAILED', 'The server is busy. Please try again in a moment.');
      const body = (await r.json()) as ApiEnvelope<{ accessToken: string }>;
      const t = body.data?.accessToken ?? null;
      useAuthStore.getState().setToken(t);
      return t;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
};

interface RequestOpts extends Omit<RequestInit, 'body'> {
  body?: unknown;
  /** Return the full envelope (data + meta) instead of data only. */
  raw?: boolean;
  onUploadProgress?: (pct: number) => void;
}

async function request<T>(path: string, opts: RequestOpts = {}, retried = false): Promise<T> {
  const token = useAuthStore.getState().accessToken;
  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers as Record<string, string>) };
  if (!isForm && opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers,
    credentials: 'include',
    body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
  });

  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    const t = await refreshAccessToken();
    if (t) return request<T>(path, opts, true);
    useAuthStore.getState().clear();
  }

  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    if (!res.ok) throw new ApiError(res.status, 'HTTP_ERROR', res.statusText || 'Request failed');
    return (await res.blob()) as unknown as T;
  }
  const body = (await res.json()) as ApiEnvelope<T>;
  if (!res.ok || body.success === false) {
    const e = body.error ?? { code: 'HTTP_ERROR', message: res.statusText };
    throw new ApiError(res.status, e.code, e.message, e.details);
  }
  return (opts.raw ? body : body.data) as T;
}

/** XHR upload so we can report progress (fetch has no upload progress). */
export const uploadWithProgress = <T>(path: string, form: FormData, onProgress?: (pct: number) => void, retried = false): Promise<T> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}${path}`);
    xhr.withCredentials = true;
    const token = useAuthStore.getState().accessToken;
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = async () => {
      if (xhr.status === 401 && !retried) {
        const t = await refreshAccessToken().catch(() => null);
        if (t) return uploadWithProgress<T>(path, form, onProgress, true).then(resolve, reject);
      }
      try {
        const body = JSON.parse(xhr.responseText) as ApiEnvelope<T>;
        if (xhr.status >= 400 || !body.success) reject(new ApiError(xhr.status, body.error?.code ?? 'HTTP_ERROR', body.error?.message ?? 'Upload failed', body.error?.details));
        else resolve(body.data as T);
      } catch {
        reject(new ApiError(xhr.status, 'HTTP_ERROR', 'Upload failed'));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK_ERROR', 'Network error during upload'));
    xhr.send(form);
  });

/** Download a file (CSV export etc.) with auth. */
export const downloadFile = async (path: string, filename: string) => {
  const blob = await request<Blob>(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

export const api = {
  get: <T>(path: string, opts?: RequestOpts) => request<T>(path, { ...opts, method: 'GET' }),
  list: <T>(path: string) => request<{ data: T[]; meta: PageMeta }>(path, { method: 'GET', raw: true }),
  post: <T>(path: string, body?: unknown, opts?: RequestOpts) => request<T>(path, { ...opts, method: 'POST', body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Something went wrong');
