/* Sadda Adda Admin Service Worker: Background Order Push + ACCEPT / REJECT Actions */

const SHELL_CACHE = 'sa-admin-shell-v1';
const SHELL_ASSETS = ['/', '/manifest.json', '/icons/icon-192.png', '/icons/badge-72.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io')) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/')));
    return;
  }
  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.json') {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'New Order', body: event.data?.text() || 'Open admin app to view.' };
  }

  const options = {
    body: data.body || '',
    icon: data.icon || '/icons/icon-192.png',
    badge: data.badge || '/icons/badge-72.png',
    tag: data.tag || 'sa-admin-order',
    renotify: true,
    requireInteraction: Boolean(data.requireInteraction),
    vibrate: [250, 100, 250, 100, 400],
    data: {
      url: data.url || '/',
      orderId: data.orderId || null,
      orderNumber: data.orderNumber || null,
      actionToken: data.actionToken || null,
      apiBaseUrl: data.apiBaseUrl || self.location.origin,
    },
  };

  if (Array.isArray(data.actions) && data.actions.length > 0) {
    options.actions = data.actions;
  }

  event.waitUntil(self.registration.showNotification(data.title || 'Sadda Adda Admin', options));
});

async function openOrFocusUrl(targetUrl) {
  const fullUrl = new URL(targetUrl, self.location.origin).href;
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) {
    if (client.url.startsWith(self.location.origin) && 'focus' in client) {
      await client.navigate(fullUrl).catch(() => {});
      return client.focus();
    }
  }
  return self.clients.openWindow(fullUrl);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action;

  if ((action === 'ACCEPT' || action === 'REJECT') && data.actionToken) {
    event.waitUntil(
      (async () => {
        try {
          const endpoint = `${data.apiBaseUrl || self.location.origin}/api/notifications/action`;
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              actionToken: data.actionToken,
              action,
              reason: action === 'REJECT' ? 'Rejected from lock-screen notification' : undefined,
            }),
          });
          const json = await resp.json().catch(() => ({}));
          if (resp.ok) {
            await self.registration.showNotification(
              action === 'ACCEPT'
                ? `Accepted ${json.orderNumber || ''}`
                : `Rejected ${json.orderNumber || ''}`,
              {
                body:
                  action === 'ACCEPT'
                    ? `Order accepted (ETA ~${json.estimatedPrepMinutes || 15} mins). Student notified.`
                    : 'Order rejected and full refund initiated.',
                icon: '/icons/icon-192.png',
                badge: '/icons/badge-72.png',
                tag: `order-ack-${data.orderId || ''}`,
              }
            );
            return;
          }
          await openOrFocusUrl(json.fallbackUrl || data.url || '/');
        } catch {
          await openOrFocusUrl(data.url || '/');
        }
      })()
    );
    return;
  }

  event.waitUntil(openOrFocusUrl(data.url || '/'));
});
