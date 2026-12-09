import { api } from "./api";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export async function ensurePushSubscription(groupId?: string) {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { supported: false, subscribed: false, reason: "Push not supported in this browser." };
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return { supported: true, subscribed: false, reason: "Notification permission not granted." };

  const keyRes = await api<{ publicKey: string | null; enabled: boolean }>("/api/push/vapid-public-key", { queueOnOffline: false } as any);
  if (!keyRes.enabled || !keyRes.publicKey) {
    return { supported: true, subscribed: false, reason: "Server VAPID key not configured yet (subscription UI ready)." };
  }
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  const sub = existing || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(keyRes.publicKey) });
  const json = sub.toJSON() as any;
  await api("/api/push/subscribe", { method: "POST", body: JSON.stringify({ groupId, subscription: { endpoint: sub.endpoint, keys: json.keys }, userAgent: navigator.userAgent }), queueOnOffline: false } as any);
  return { supported: true, subscribed: true };
}

export async function unsubscribePush() {
  if (!("serviceWorker" in navigator)) return { ok: true };
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return { ok: true };
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => null);
  await api("/api/push/unsubscribe", { method: "POST", body: JSON.stringify({ endpoint }), queueOnOffline: false } as any).catch(() => null);
  return { ok: true };
}
