const TOKEN_KEY = "jumuika_token";

export function getToken() { return localStorage.getItem(TOKEN_KEY); }
export function setToken(token: string) { localStorage.setItem(TOKEN_KEY, token); }
export function clearToken() { localStorage.removeItem(TOKEN_KEY); }

import { enqueueMutation, shouldQueueMethod } from "./offlineQueue";

type ApiOptions = RequestInit & { queueOnOffline?: boolean };

function isNetworkError(e: any) {
  return e instanceof TypeError || /failed to fetch|network/i.test(String(e?.message || e));
}

export async function apiRaw<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { "Content-Type": "application/json", ...(options.headers as any || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as any)?.error || `Request failed (${res.status})`;
    const err: any = new Error(msg);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const queueOnOffline = options.queueOnOffline !== false;
  try {
    return await apiRaw<T>(path, options);
  } catch (e: any) {
    const offline = typeof navigator !== "undefined" ? !navigator.onLine : false;
    const canQueue = queueOnOffline && shouldQueueMethod(method) && !!getToken() && (offline || isNetworkError(e)) && !(e && typeof e.status === 'number');
    if (canQueue) {
      let body: any = undefined;
      if (typeof options.body === "string") { try { body = JSON.parse(options.body); } catch { body = options.body; } }
      else if (options.body && typeof FormData !== "undefined" && options.body instanceof FormData) {
        // Cannot safely queue FormData in localStorage.
        throw e;
      } else if (options.body !== undefined) {
        body = options.body as any;
      }
      const q = enqueueMutation({ method, path, body, headers: options.headers as any });
      return { queued: true, offline, queueId: q.id, message: "Saved offline. Will sync when connection returns." } as any as T;
    }
    throw e;
  }
}
