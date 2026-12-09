export type QueuedMutation = {
  id: string;
  method: string;
  path: string;
  body?: any;
  headers?: Record<string, string>;
  createdAt: string;
  attempts: number;
  lastError?: string;
  idempotencyKey: string;
};

const KEY = 'jumuika_offline_queue_v1';
const listeners = new Set<() => void>();

function notify() { listeners.forEach((fn) => fn()); }
function uid() { return (globalThis.crypto?.randomUUID?.() || `q_${Date.now()}_${Math.random().toString(36).slice(2,10)}`); }

export function subscribeQueue(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }

export function getQueue(): QueuedMutation[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
function saveQueue(items: QueuedMutation[]) { localStorage.setItem(KEY, JSON.stringify(items)); notify(); }

export function enqueueMutation(input: { method: string; path: string; body?: any; headers?: Record<string,string> }) {
  const items = getQueue();
  const item: QueuedMutation = { id: uid(), method: input.method.toUpperCase(), path: input.path, body: input.body, headers: input.headers, createdAt: new Date().toISOString(), attempts: 0, idempotencyKey: uid() };
  items.push(item);
  saveQueue(items);
  return item;
}

export function removeQueuedMutation(id: string) { saveQueue(getQueue().filter((x) => x.id !== id)); }
export function updateQueuedMutation(id: string, patch: Partial<QueuedMutation>) { saveQueue(getQueue().map((x) => x.id === id ? { ...x, ...patch } : x)); }
export function clearQueue() { saveQueue([]); }

export function shouldQueueMethod(method?: string) {
  const m = (method || 'GET').toUpperCase();
  return m !== 'GET' && m !== 'HEAD';
}
