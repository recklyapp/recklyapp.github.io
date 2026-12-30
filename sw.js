// Reckly · Service worker: SOLO muestra las notificaciones y abre Reckly al tocarlas.
// No intercepta la red ni guarda copias de la app (no hay evento "fetch"): las
// actualizaciones siguen llegando igual que siempre.
'use strict';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const TIPOS = ['diario', 'reporte', 'pago', 'prueba'];

self.addEventListener('push', e => {
  let d = {};
  try { d = (e.data && e.data.json()) || {}; } catch (err) {}
  const tipo = TIPOS.includes(d.k) ? d.k : 'general'; // sin texto: solo abre Reckly
  // Siempre se muestra algo: iPhone retira el permiso si llega un aviso y no se muestra.
  e.waitUntil(self.registration.showNotification(String(d.t || 'Reckly').slice(0, 80), {
    body: String(d.c || 'Tienes un recordatorio. Toca para abrir Reckly.').slice(0, 240),
    icon: 'icon-192.png',
    badge: 'badge-96.png',
    lang: 'es',
    tag: 'reckly-' + tipo,        // un aviso nuevo reemplaza al anterior del mismo tipo
    data: { tipo }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const tipo = TIPOS.includes(e.notification.data && e.notification.data.tipo) ? e.notification.data.tipo : 'general';
  const base = self.registration.scope;
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const abierta = ventanas.find(v => v.url.split(/[?#]/)[0] === base || v.url.split(/[?#]/)[0] === base + 'index.html');
    if (abierta) {
      try {
        const v = await abierta.focus();
        (v || abierta).postMessage({ reckly: 'aviso', tipo });
        return;
      } catch (err) {}
    }
    await self.clients.openWindow(base + 'index.html?aviso=' + tipo);
  })());
});
