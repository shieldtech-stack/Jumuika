import { apiRaw, getToken } from './api';
import { getQueue, removeQueuedMutation, updateQueuedMutation, QueuedMutation } from './offlineQueue';

let syncing = false;
const listeners = new Set<(s: SyncState) => void>();
export type SyncState = { online: boolean; syncing: boolean; pending: number; lastSyncAt?: string; lastError?: string };
let state: SyncState = { online: typeof navigator === 'undefined' ? true : navigator.onLine, syncing: false, pending: 0 };

function emit(patch: Partial<SyncState> = {}) {
  const pending = getQueue().length;
  state = { ...state, ...patch, pending, online: typeof navigator === 'undefined' ? state.online : navigator.onLine };
  listeners.forEach((fn) => fn(state));
}
export function getSyncState() { emit(); return state; }
export function subscribeSync(fn: (s: SyncState) => void) { listeners.add(fn); fn(getSyncState()); return () => listeners.delete(fn); }

export async function syncQueuedMutations() {
  if (syncing) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) { emit({ syncing: false }); return; }
  if (!getToken()) { emit({ syncing: false }); return; }
  const items = getQueue();
  if (items.length === 0) { emit({ syncing: false, lastError: undefined }); return; }
  syncing = true;
  emit({ syncing: true, lastError: undefined });
  try {
    for (const item of items) {
      try {
        await replayItem(item);
        removeQueuedMutation(item.id);
      } catch (e: any) {
        const msg = String(e?.message || e);
        // Drop obvious validation/permission/conflict errors; keep network/server-unknown for retry.
        const drop = /not found|invalid|forbidden|insufficient|already|required|closed|cannot|unauthor|conflict/i.test(msg) && !/failed to fetch|network|timeout|502|503|504/i.test(msg);
        if (drop) {
          console.warn('[sync] dropping queued mutation', item.method, item.path, msg);
          removeQueuedMutation(item.id);
          continue;
        }
        updateQueuedMutation(item.id, { attempts: (item.attempts || 0) + 1, lastError: msg });
        emit({ lastError: msg, syncing: false });
        syncing = false;
        return;
      }
    }
    emit({ syncing: false, lastSyncAt: new Date().toISOString(), lastError: undefined });
  } finally {
    syncing = false;
    emit({ syncing: false });
  }
}

async function replayItem(item: QueuedMutation) {
  await apiRaw(item.path, {
    method: item.method,
    body: item.body === undefined ? undefined : JSON.stringify(item.body),
    headers: { ...(item.headers || {}), 'x-idempotency-key': item.idempotencyKey },
  });
}

export function initSync() {
  if (typeof window === 'undefined') return;
  const onOnline = () => { emit({ online: true }); void syncQueuedMutations(); };
  const onOffline = () => { emit({ online: false }); };
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  emit();
  if (navigator.onLine) void syncQueuedMutations();
}
