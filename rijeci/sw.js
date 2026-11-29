// Service worker: shows the daily reminder push and opens the game on tap.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data && e.data.text() }; }
  const title = d.title || '🔔 Riječi dana te čekaju!';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || 'Pogodi rijeku i planinu dana i popni se korak bliže vrhu ⛰️',
    icon: 'icon-192.png',
    tag: 'rijec-dana',
    renotify: true,
    data: { url: d.url || './?src=push' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) { c.focus(); return c.navigate(url); }
    return self.clients.openWindow(url);
  }));
});
