import { apiFetch } from './api.js';

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isIosDevice() {
  if (typeof navigator === 'undefined') return false;
  return /iP(ad|hone|od)/.test(navigator.userAgent);
}

export function isIosSafari() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iP(ad|hone|od)/.test(ua) && /WebKit/.test(ua) && !/CriOS|FxiOS/.test(ua);
}

export function isStandalonePwa() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

export async function getPushStatus() {
  if (!isPushSupported()) {
    return { state: 'unsupported', permission: 'default', subscription: null };
  }

  let vapid = { configured: false, publicKey: null };
  try {
    vapid = await apiFetch('/api/notifications/vapid-public-key');
  } catch {
    return { state: 'error', permission: Notification.permission, subscription: null };
  }

  if (!vapid.configured || !vapid.publicKey) {
    return { state: 'not_configured', permission: Notification.permission, subscription: null };
  }

  const permission = Notification.permission;
  if (permission === 'denied') {
    return { state: 'denied', permission, subscription: null, vapidPublicKey: vapid.publicKey };
  }

  const reg = await navigator.serviceWorker.getRegistration('/sw.js').catch(() => null);
  if (!reg) {
    return { state: 'prompt', permission, subscription: null, vapidPublicKey: vapid.publicKey };
  }

  const sub = await reg.pushManager.getSubscription();
  if (!sub) {
    return { state: 'prompt', permission, subscription: null, vapidPublicKey: vapid.publicKey };
  }

  return { state: 'enabled', permission, subscription: sub, vapidPublicKey: vapid.publicKey };
}

export async function enablePushNotifications(deviceLabel = '') {
  if (!isPushSupported()) {
    throw new Error('Push notifications are not supported in this browser.');
  }

  const vapid = await apiFetch('/api/notifications/vapid-public-key');
  if (!vapid.configured || !vapid.publicKey) {
    throw new Error('Server VAPID keys are not configured yet.');
  }

  // Must be triggered from an explicit user click
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notification permission denied. Enable it in browser site settings.'
        : 'Notification permission dismissed.'
    );
  }

  const reg = await registerServiceWorker();
  await navigator.serviceWorker.ready;

  let subscription = await reg.pushManager.getSubscription();
  if (!subscription) {
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
    });
  }

  const detectedLabel =
    deviceLabel.trim() ||
    `${/Android/i.test(navigator.userAgent) ? 'Android' : /iPhone|iPad/i.test(navigator.userAgent) ? 'iOS' : 'Desktop'} Browser`;

  await apiFetch('/api/notifications/subscribe', {
    method: 'POST',
    body: {
      subscription: subscription.toJSON(),
      deviceLabel: detectedLabel,
    },
  });

  return subscription;
}

export async function disablePushNotifications() {
  const reg = await navigator.serviceWorker.getRegistration('/sw.js').catch(() => null);
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (sub) {
    await apiFetch('/api/notifications/unsubscribe', {
      method: 'POST',
      body: { endpoint: sub.endpoint },
    }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
}

/**
 * Silent one-time-per-device sync:
 * If the user ALREADY granted notification permission once on this device,
 * automatically ensure their PushSubscription is active and saved in MongoDB
 * on every app open — zero repeat prompts, stays ON for the lifetime of the device.
 */
export async function syncExistingPushSubscription() {
  if (!isPushSupported() || Notification.permission !== 'granted') return false;
  try {
    const vapid = await apiFetch('/api/notifications/vapid-public-key');
    if (!vapid.configured || !vapid.publicKey) return false;

    const reg = await registerServiceWorker();
    await navigator.serviceWorker.ready;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
      });
    }

    const label = `${/Android/i.test(navigator.userAgent) ? 'Android' : /iPhone|iPad/i.test(navigator.userAgent) ? 'iPhone' : 'Desktop'} Admin`;
    await apiFetch('/api/notifications/subscribe', {
      method: 'POST',
      body: { subscription: sub.toJSON(), deviceLabel: label },
    });
    return true;
  } catch {
    return false;
  }
}
