// Web Push in the service worker (SPEC §9), loaded by the generated worker.
// iOS revokes permission for a push that shows nothing, so every push shows a
// notification. An iPhone shows most by itself (server/push.ts), without this.
const APP = 'Fermentation Log';

self.addEventListener('push', (event) => {
  let notice = {};
  try {
    notice = event.data ? event.data.json() : {};
  } catch {
    notice = { body: event.data ? event.data.text() : '' };
  }
  // Other browsers get the declarative format here.
  if (notice.notification) notice = { ...notice.notification, url: new URL(notice.notification.navigate).pathname };
  event.waitUntil(
    self.registration.showNotification(notice.title || APP, {
      body: notice.body || '',
      tag: notice.tag,
      icon: '/icon-192.png',
      data: { url: notice.url || '/' },
    }),
  );
});

// The app opens the screen itself (lib/tapped.ts): a window that iOS is still
// waking up refuses `navigate`, and then the tap only brought up whatever was
// there. So the screen is also left in a cache, for the app to find when ready.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  const open = async () => {
    try {
      await (await caches.open('tapped')).put('/tapped', new Response(JSON.stringify({ url, at: Date.now() })));
    } catch {
      // The message below is enough for a window that is awake.
    }
    const [window] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!window) return self.clients.openWindow(url);
    window.postMessage({ tapped: url });
    return window.focus().catch(() => self.clients.openWindow(url));
  };
  event.waitUntil(open());
});
