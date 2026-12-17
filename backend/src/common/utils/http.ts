/** fetch with timeout + JSON parsing. External provider adapters use this (tests stub global fetch). */
export interface HttpResult<T = any> { ok: boolean; status: number; data: T; headers: Headers } // eslint-disable-line @typescript-eslint/no-explicit-any

export const httpJson = async <T = any>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<HttpResult<T>> => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { timeoutMs = 20_000, ...rest } = init;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...rest, signal: ctrl.signal });
    const text = await res.text();
    let data: unknown = text;
    try { data = text ? JSON.parse(text) : {}; } catch { /* keep text */ }
    return { ok: res.ok, status: res.status, data: data as T, headers: res.headers };
  } finally {
    clearTimeout(t);
  }
};
