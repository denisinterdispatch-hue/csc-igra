// CSC igre - minimal service worker so Android Chrome offers "Install app".
// Network only: games always load fresh from the site (no offline cache).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
