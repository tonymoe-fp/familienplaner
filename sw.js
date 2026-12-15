// Familienplaner – Service Worker: empfängt Mitteilungen (Web Push) und zeigt sie an.
// Bewusst OHNE Zwischenspeicher (kein "fetch"-Handler): die App lädt immer frisch vom Server.

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (ereignis) {
  ereignis.waitUntil(self.clients.claim());
});

// Mitteilung eingetroffen: sofort anzeigen (iOS verlangt sichtbare Mitteilungen)
self.addEventListener('push', function (ereignis) {
  var daten = {};
  try { daten = ereignis.data ? ereignis.data.json() : {}; } catch (_) { daten = { text: ereignis.data ? ereignis.data.text() : '' }; }
  ereignis.waitUntil(self.registration.showNotification(daten.titel || 'Familienplaner', {
    body: daten.text || '',
    tag: daten.tag || undefined,
    icon: 'icon-v2-192.png',
    data: { url: daten.url || './' }
  }));
});

// Antippen: Planer öffnen (oder nach vorne holen) und die passende Seite zeigen
self.addEventListener('notificationclick', function (ereignis) {
  ereignis.notification.close();
  var ziel = new URL((ereignis.notification.data && ereignis.notification.data.url) || './', self.registration.scope).href;
  var seite = new URL(ziel).searchParams.get('seite');
  ereignis.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (fenster) {
    for (var i = 0; i < fenster.length; i++) {
      if (fenster[i].url.indexOf(self.registration.scope) === 0) {
        if (seite) fenster[i].postMessage({ seite: seite });
        return fenster[i].focus();
      }
    }
    return self.clients.openWindow(ziel);
  }));
});
