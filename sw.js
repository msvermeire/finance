'use strict';
// Changer VERSION à chaque mise à jour de l'écran. Le préfixe évite de toucher aux copies locales d'une autre appli de la même adresse.
const PREFIXE = 'finance-synectics-', VERSION = PREFIXE + '18', FICHIERS = ['./', 'index.html', 'app.js', 'objectifs.js', 'manifest.webmanifest', 'icone-180.png', 'icone-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n.startsWith(PREFIXE) && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())));
// Réseau d'abord, copie locale si le téléphone est hors ligne
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(VERSION).then(x => x.put(e.request, c))); } return r; })
    .catch(() => caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || Response.error())));
});
