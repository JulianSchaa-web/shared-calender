// Service Worker: zeigt Mitteilungen an und öffnet beim Antippen die App.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL('./?event=' + encodeURIComponent(e.notification.data && e.notification.data.id || ''), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ openEvent: e.notification.data && e.notification.data.id }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
