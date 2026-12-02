import { isStandalone } from "./pwa";

const READY_TIMEOUT_MS = 4000;

export function urlBase64ToUint8Array(value) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

export function vapidKey() {
  return (import.meta.env && import.meta.env.VITE_VAPID_PUBLIC_KEY) || "";
}

export function pushConfigured() {
  return vapidKey().length > 0;
}

export function pushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function timeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function reminderEnvironment() {
  if (!pushConfigured()) return "not-configured";
  const ios = typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
  if (ios && !isStandalone()) return "ios-install";
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return "ready";
}

async function readyRegistration() {
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), READY_TIMEOUT_MS));
  const registration = await Promise.race([navigator.serviceWorker.ready, timeout]);
  if (!registration) throw new Error("service worker is not ready");
  return registration;
}

export async function currentSubscription() {
  try {
    const registration = await readyRegistration();
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function enableReminders({ userId, hour, lang }) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  const registration = await readyRegistration();
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey()) });
  }
  const api = await import("../api/pushSubscriptions");
  await api.saveSubscription(userId, subscription, { hour, lang, tz: timeZone() });
  return "enabled";
}

export async function updateReminders({ userId, hour, lang }) {
  const subscription = await currentSubscription();
  if (!subscription) return false;
  const api = await import("../api/pushSubscriptions");
  await api.saveSubscription(userId, subscription, { hour, lang, tz: timeZone() });
  return true;
}

export async function disableReminders() {
  const subscription = await currentSubscription();
  if (!subscription) return;
  const api = await import("../api/pushSubscriptions");
  await api.removeSubscription(subscription.endpoint);
  await subscription.unsubscribe();
}