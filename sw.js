/* Synergia service worker: εφαρμογή offline + αποθήκευση άρθρων/εικόνων + ειδοποιήσεις (OneSignal) */
try { importScripts('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js'); } catch (e) { /* χωρίς internet στην εγκατάσταση */ }
var V = 'syn-v12';
var SHELL = ['./', 'index.html', 'assets/app.css?v=12', 'assets/app.js?v=12', 'assets/logo.png', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/apple-touch-icon.png', 'data/category-map.json', 'data/authors.json'];
var DATA = 'syn-data', IMG = 'syn-img', FONT = 'syn-font';

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return [V, DATA, IMG, FONT].indexOf(k) < 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function networkFirst(req, cacheName) {
  return fetch(req).then(function (res) {
    if (res && (res.ok || res.type === 'opaque')) { var cp = res.clone(); caches.open(cacheName).then(function (c) { c.put(req, cp); }); }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreVary: true }).then(function (r) { return r || Promise.reject(new Error('offline')); });
  });
}
function cacheFirst(req, cacheName, max) {
  return caches.match(req).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) {
      if (res && (res.ok || res.type === 'opaque')) {
        var cp = res.clone();
        caches.open(cacheName).then(function (c) {
          c.put(req, cp).then(function () { if (max) trim(c, max); });
        });
      }
      return res;
    });
  });
}
function trim(cache, max) {
  cache.keys().then(function (keys) { if (keys.length > max) cache.delete(keys[0]).then(function () { trim(cache, max); }); });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (/onesignal\.com$/.test(url.hostname)) return;
  if (url.origin === location.origin) {
    if (req.mode === 'navigate') {
      e.respondWith(fetch(req).catch(function () { return caches.match('index.html'); }));
    } else {
      e.respondWith(networkFirst(req, V));
    }
    return;
  }
  if (/synergia\.org\.gr$/.test(url.hostname) && url.pathname.indexOf('/wp-json/') >= 0) { e.respondWith(networkFirst(req, DATA)); return; }
  if (url.hostname === 'script.google.com') { e.respondWith(networkFirst(req, DATA)); return; }
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) { e.respondWith(cacheFirst(req, FONT, 30)); return; }
  if (req.destination === 'image') { e.respondWith(cacheFirst(req, IMG, 120)); return; }
});
