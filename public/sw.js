// Service worker: shows notifications and opens the right screen when one is tapped. No caching, no fetch handling.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const show = (d) => self.registration.showNotification(d.title || 'Tracker', {
  body: d.body || '',
  tag: d.tag || undefined,
  icon: '/icon-192-v2.png',
  badge: '/icon-192-v2.png',
  // Only screens inside this app.
  data: { type: d.type || '', url: /^\/\?go=[a-z]+$/.test(d.url || '') ? d.url : '/' },
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Tracker', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(show(d));
});

// "Send a test" in Settings shows one straight away, the same way a real one is shown.
self.addEventListener('message', (e) => { if (e.data?.show) e.waitUntil(show(e.data.show)); });

// App open (or in the background): bring it forward and tell it where to go. Closed: open it there.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil((async () => {
    const ws = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = ws.find((c) => 'focus' in c);
    if (!w) return self.clients.openWindow(url);
    w.postMessage({ go: url });
    try { await w.focus(); } catch { return self.clients.openWindow(url); }
  })());
});
