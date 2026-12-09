// Service Worker: Push-Nachrichten empfangen und anzeigen, beim Antippen die App öffnen.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Unser Kalender', body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Unser Kalender', {
    body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png', tag: d.id ? 'ev-' + d.id : undefined, data: { id: d.id },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const id = e.notification.data && e.notification.data.id || '';
  const url = new URL('./?event=' + encodeURIComponent(id), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ openEvent: id }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
